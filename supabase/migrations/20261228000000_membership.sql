-- Phase 2: restrict membership (ADR 0005, docs/SECURITY.md access matrix).
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, supabase_auth_admin; -- helpers only; no tables here

create or replace function private.normalize_email(e text) returns text
language sql immutable parallel safe set search_path = '' as $$ select lower(btrim(e)) $$;

-- ---------------------------------------------------------------- tables
create table public.allowlist (
  email_normalized text primary key check (email_normalized = lower(btrim(email_normalized)) and position('@' in email_normalized) > 1),
  initial_role text not null default 'user' check (initial_role in ('user', 'admin')),
  added_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  email_normalized text not null check (email_normalized = lower(btrim(email_normalized)) and position('@' in email_normalized) > 1),
  token_digest bytea not null unique check (length(token_digest) = 32),
  issued_by uuid references auth.users (id) on delete set null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  consumed_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  check (expires_at = issued_at + interval '7 days'),
  check ((consumed_at is null) = (consumed_by is null) or consumed_by is null)
);
create index invitations_email_open_idx on public.invitations (email_normalized) where consumed_at is null and revoked_at is null;

create table public.memberships (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  status text not null default 'active' check (status in ('active', 'suspended', 'deleting')),
  source text not null check (source in ('allowlist', 'invitation')),
  activated_at timestamptz not null default now(),
  status_changed_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references public.memberships (user_id) on delete cascade,
  email_normalized text not null unique,
  first_name text check (char_length(first_name) <= 80),
  last_name text check (char_length(last_name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_settings (
  user_id uuid primary key references public.profiles (user_id) on delete cascade,
  locale text not null default 'en' check (locale in ('en', 'uk', 'fr')),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  borders boolean not null default true,
  card_mode text not null default 'image' check (card_mode in ('image', 'image_name', 'image_name_category')),
  columns_phone smallint not null default 2 check (columns_phone between 1 and 4),
  columns_tablet smallint not null default 3 check (columns_tablet between 1 and 6),
  columns_desktop smallint not null default 5 check (columns_desktop between 1 and 8),
  batch_size smallint not null default 25 check (batch_size between 10 and 100),
  updated_at timestamptz not null default now()
);

create table public.quota_defaults (
  singleton boolean primary key default true check (singleton),
  max_items integer not null default 200 check (max_items >= 0),
  max_bytes bigint not null default 52428800 check (max_bytes >= 0), -- 50 MiB
  max_outfits integer not null default 200 check (max_outfits >= 0),
  max_links integer not null default 20 check (max_links >= 0),
  revision integer not null default 1
);
insert into public.quota_defaults default values;

create table public.user_quotas (
  user_id uuid primary key references public.memberships (user_id) on delete cascade,
  max_items integer not null check (max_items >= 0),
  max_bytes bigint not null check (max_bytes >= 0),
  max_outfits integer not null check (max_outfits >= 0),
  max_links integer not null check (max_links >= 0),
  revision integer not null default 1
);

create table public.usage (
  user_id uuid primary key references public.memberships (user_id) on delete cascade,
  item_count integer not null default 0 check (item_count >= 0),
  stored_bytes bigint not null default 0 check (stored_bytes >= 0),
  outfit_count integer not null default 0 check (outfit_count >= 0),
  active_links integer not null default 0 check (active_links >= 0),
  reserved_items integer not null default 0 check (reserved_items >= 0),
  reserved_bytes bigint not null default 0 check (reserved_bytes >= 0),
  revision integer not null default 1
);

create table public.audit_events (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  target text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- helpers
create or replace function private.is_active_member(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.user_id = uid and m.status = 'active')
$$;
create or replace function private.is_admin(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.user_id = uid and m.status = 'active' and m.role = 'admin')
$$;
revoke all on function private.is_active_member(uuid), private.is_admin(uuid) from public;
grant execute on function private.is_active_member(uuid), private.is_admin(uuid) to authenticated;

-- Sessions end when a membership leaves 'active'. RLS also fails closed on the next request.
create or replace function private.teardown_sessions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'active' and old.status = 'active' then
    delete from auth.sessions where user_id = new.user_id; -- cascades refresh tokens
  end if;
  new.status_changed_at := now();
  return new;
end $$;
create trigger memberships_status_teardown before update of status on public.memberships
  for each row when (old.status is distinct from new.status) execute function private.teardown_sessions();

-- Email on a profile never changes after creation.
create or replace function private.profile_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.email_normalized <> old.email_normalized or new.user_id <> old.user_id then
    raise exception 'immutable_identity' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function private.profile_guard();

-- ---------------------------------------------------------------- Auth hook
create or replace function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e text := private.normalize_email(event #>> '{user,email}');
begin
  if e is not null and (
    exists (select 1 from public.allowlist a where a.email_normalized = e)
    or exists (select 1 from public.invitations i where i.email_normalized = e
               and i.consumed_at is null and i.revoked_at is null and i.expires_at > now())
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'admission_denied'));
end $$;
revoke all on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
grant select on public.allowlist, public.invitations to supabase_auth_admin;

-- ---------------------------------------------------------------- activation
create or replace function public.activate(invitation_token text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  u record;
  mail text;
  role_v text;
  source_v text;
  inv_id uuid;
  d public.quota_defaults%rowtype;
  m public.memberships%rowtype;
begin
  if uid is null then raise exception 'admission_denied' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0)); -- serialize replays by one user

  select * into m from public.memberships where user_id = uid;
  if found then
    return jsonb_build_object('status', m.status, 'role', m.role, 'created', false);
  end if;

  select id, email, email_confirmed_at into u from auth.users where id = uid;
  if not found or u.email_confirmed_at is null then raise exception 'admission_denied' using errcode = '42501'; end if;
  mail := private.normalize_email(u.email);

  select initial_role into role_v from public.allowlist where email_normalized = mail;
  if found then
    source_v := 'allowlist';
  elsif invitation_token is not null then
    select id into inv_id from public.invitations
      where token_digest = sha256(convert_to(invitation_token, 'utf8'))
        and email_normalized = mail and consumed_at is null and revoked_at is null and expires_at > now()
      for update;
    if not found then raise exception 'admission_denied' using errcode = '42501'; end if;
    update public.invitations set consumed_at = now(), consumed_by = uid where id = inv_id;
    role_v := 'user';
    source_v := 'invitation';
  else
    raise exception 'admission_denied' using errcode = '42501';
  end if;

  insert into public.memberships (user_id, role, status, source) values (uid, role_v, 'active', source_v);
  insert into public.profiles (user_id, email_normalized) values (uid, mail);
  insert into public.user_settings (user_id) values (uid);
  select * into d from public.quota_defaults where singleton;
  insert into public.user_quotas (user_id, max_items, max_bytes, max_outfits, max_links)
    values (uid, d.max_items, d.max_bytes, d.max_outfits, d.max_links);
  insert into public.usage (user_id) values (uid);
  -- Phase 4 adds the one-time category seed here.
  insert into public.audit_events (actor, action, target, details)
    values (uid, 'membership.activated', uid::text, jsonb_build_object('source', source_v, 'role', role_v));
  return jsonb_build_object('status', 'active', 'role', role_v, 'created', true);
end $$;
revoke all on function public.activate(text) from public, anon;
grant execute on function public.activate(text) to authenticated;

create or replace function public.create_invitation(invitee_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := encode(extensions.gen_random_bytes(32), 'hex');
  mail text := private.normalize_email(invitee_email);
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if mail is null or position('@' in mail) < 2 then raise exception 'invalid_email' using errcode = '22023'; end if;
  insert into public.invitations (email_normalized, token_digest, issued_by, issued_at, expires_at)
    values (mail, sha256(convert_to(token, 'utf8')), auth.uid(), now(), now() + interval '7 days');
  insert into public.audit_events (actor, action, target) values (auth.uid(), 'invitation.created', mail);
  return token; -- shown once; only the digest is stored
end $$;
create or replace function public.revoke_invitation(invitation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.invitations set revoked_at = now() where id = invitation_id and consumed_at is null and revoked_at is null;
  insert into public.audit_events (actor, action, target) values (auth.uid(), 'invitation.revoked', invitation_id::text);
end $$;
revoke all on function public.create_invitation(text), public.revoke_invitation(uuid) from public, anon;
grant execute on function public.create_invitation(text), public.revoke_invitation(uuid) to authenticated;

-- ---------------------------------------------------------------- RLS and grants
alter table public.allowlist enable row level security;
alter table public.invitations enable row level security;
alter table public.memberships enable row level security;
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.quota_defaults enable row level security;
alter table public.user_quotas enable row level security;
alter table public.usage enable row level security;
alter table public.audit_events enable row level security;

revoke all on public.allowlist, public.invitations, public.memberships, public.profiles, public.user_settings,
  public.quota_defaults, public.user_quotas, public.usage, public.audit_events from anon, authenticated;

-- Own membership row stays readable while suspended so the app can show the support path.
grant select on public.memberships to authenticated;
create policy memberships_read_own on public.memberships for select to authenticated using (user_id = auth.uid());

grant select, update (first_name, last_name) on public.profiles to authenticated;
create policy profiles_read_own on public.profiles for select to authenticated
  using (user_id = auth.uid() and private.is_active_member());
create policy profiles_update_own on public.profiles for update to authenticated
  using (user_id = auth.uid() and private.is_active_member())
  with check (user_id = auth.uid() and private.is_active_member());

grant select, update (locale, theme, borders, card_mode, columns_phone, columns_tablet, columns_desktop, batch_size)
  on public.user_settings to authenticated;
create policy settings_read_own on public.user_settings for select to authenticated
  using (user_id = auth.uid() and private.is_active_member());
create policy settings_update_own on public.user_settings for update to authenticated
  using (user_id = auth.uid() and private.is_active_member())
  with check (user_id = auth.uid() and private.is_active_member());

-- Quotas and usage: owners read their own; admins read aggregates (not wardrobe content).
grant select on public.user_quotas, public.usage to authenticated;
create policy quotas_read on public.user_quotas for select to authenticated
  using (private.is_active_member() and (user_id = auth.uid() or private.is_admin()));
create policy usage_read on public.usage for select to authenticated
  using (private.is_active_member() and (user_id = auth.uid() or private.is_admin()));

grant select on public.quota_defaults to authenticated;
create policy quota_defaults_admin_read on public.quota_defaults for select to authenticated using (private.is_admin());

grant select on public.allowlist to authenticated;
create policy allowlist_admin_read on public.allowlist for select to authenticated using (private.is_admin());
create policy allowlist_auth_admin_read on public.allowlist for select to supabase_auth_admin using (true);

-- Digests are never readable by clients.
grant select (id, email_normalized, issued_by, issued_at, expires_at, consumed_at, revoked_at) on public.invitations to authenticated;
create policy invitations_admin_read on public.invitations for select to authenticated using (private.is_admin());
create policy invitations_auth_admin_read on public.invitations for select to supabase_auth_admin using (true);

grant select on public.audit_events to authenticated;
create policy audit_admin_read on public.audit_events for select to authenticated using (private.is_admin());
