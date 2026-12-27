-- Phase 11a: revocable public links to a published outfit, with a per-link field mask (ADR 0010).
-- The secret is generated in the owner's browser; only its SHA-256 is stored, so a database reader cannot open a link.
-- Anonymous visitors never touch a table: the edge function calls resolve_share* with the service role.

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.memberships (user_id) on delete cascade,
  outfit uuid not null,
  token_digest bytea not null unique check (octet_length(token_digest) = 32),
  -- the image is always shown; every other field is shown only if listed
  fields text[] not null default '{}'
    check (fields <@ array['name', 'description', 'tags', 'mood', 'occasion', 'seasons', 'garment_names', 'brands', 'sizes']::text[]),
  allow_download boolean not null default false,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (owner, id),
  foreign key (owner, outfit) references public.outfits (owner, id) on delete cascade
);
create index share_links_outfit_idx on public.share_links (owner, outfit);

alter table public.share_links enable row level security;
revoke all on public.share_links from anon, authenticated;
-- column grant: the digest is never readable by a client
grant select (id, owner, outfit, fields, allow_download, expires_at, revoked_at, created_at) on public.share_links to authenticated;
create policy share_links_own on public.share_links for select to authenticated
  using (owner = (select auth.uid()) and (select private.is_active_member()));

-- A link is live until it is revoked or expires. Keeps usage.active_links informational; enforcement counts live rows.
create or replace function private.live_links(uid uuid) returns integer language sql stable set search_path = '' as $$
  select count(*)::int from public.share_links where owner = uid and revoked_at is null and (expires_at is null or expires_at > now())
$$;
create or replace function private.sync_links() returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid := coalesce(new.owner, old.owner);
begin
  update public.usage set active_links = private.live_links(uid) where user_id = uid;
  return null;
end $$;
create trigger share_links_usage after insert or update or delete on public.share_links
  for each row execute function private.sync_links();

-- ---------------------------------------------------------------- owner operations
create or replace function public.create_share_link(p_outfit uuid, p_digest text, p_fields text[], p_download boolean, p_expires timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); lim integer; lid uuid;
begin
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then raise exception 'invalid_selection' using errcode = 'P0001'; end if;
  if p_expires is not null and p_expires <= now() then raise exception 'invalid_selection' using errcode = 'P0001'; end if;
  perform 1 from public.usage where user_id = uid for update; -- serializes the cap
  if not exists (select 1 from public.outfits where id = p_outfit and owner = uid) then raise exception 'not_found' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.outfit_versions where outfit = p_outfit and kind = 'published') then raise exception 'not_published' using errcode = 'P0001'; end if;
  select max_links into lim from public.user_quotas where user_id = uid;
  if private.live_links(uid) >= lim then raise exception 'link_limit' using errcode = 'P0001'; end if;
  insert into public.share_links (owner, outfit, token_digest, fields, allow_download, expires_at)
    values (uid, p_outfit, decode(p_digest, 'hex'), coalesce(p_fields, '{}'), coalesce(p_download, false), p_expires) returning id into lid;
  return lid;
exception
  when check_violation then raise exception 'invalid_selection' using errcode = 'P0001';
  when unique_violation then raise exception 'conflict' using errcode = 'P0001';
end $$;

create or replace function public.revoke_share_link(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member();
begin
  perform 1 from public.usage where user_id = uid for update;
  update public.share_links set revoked_at = coalesce(revoked_at, now()) where id = p_id and owner = uid;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
end $$;

-- ---------------------------------------------------------------- anonymous traffic limits
-- Counted in a table, per minute: the same for a real and an invented token, so the limiter reveals nothing.
create table private.share_throttle (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);
create or replace function private.share_allow(p_key text, p_limit integer) returns boolean language plpgsql set search_path = '' as $$
declare n integer;
begin
  insert into private.share_throttle (key, window_start, hits) values (p_key, date_trunc('minute', now()), 1)
    on conflict (key, window_start) do update set hits = private.share_throttle.hits + 1 returning hits into n;
  if random() < 0.02 then delete from private.share_throttle where window_start < now() - interval '15 minutes'; end if;
  return n <= p_limit;
end $$;

-- ---------------------------------------------------------------- the public read
-- One lookup used by both renditions. It rechecks everything on every call: token, revocation, expiry, the owner's account
-- status and the existence of a published version. Anything else is 'unavailable', never a reason.
create or replace function private.share_target(p_digest text, p_client text) returns table (
  state text, fields text[], allow_download boolean, version uuid, ratio text, title text, description text, mood text, occasion text,
  seasons text[], preview_asset uuid, published_at timestamptz, preview_key text)
language plpgsql security definer set search_path = '' as $$
declare l public.share_links%rowtype; v public.outfit_versions%rowtype; k text; d bytea;
begin
  if not private.share_allow('g', 1200) or not private.share_allow('c:' || coalesce(p_client, ''), 90) then
    return query select 'throttled'::text, null::text[], null::boolean, null::uuid, null::text, null::text, null::text, null::text, null::text, null::text[], null::uuid, null::timestamptz, null::text; return;
  end if;
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
    return query select 'unavailable'::text, null::text[], null::boolean, null::uuid, null::text, null::text, null::text, null::text, null::text, null::text[], null::uuid, null::timestamptz, null::text; return;
  end if;
  d := decode(p_digest, 'hex');
  if not private.share_allow('d:' || p_digest, 240) then
    return query select 'throttled'::text, null::text[], null::boolean, null::uuid, null::text, null::text, null::text, null::text, null::text, null::text[], null::uuid, null::timestamptz, null::text; return;
  end if;
  select * into l from public.share_links where token_digest = d and revoked_at is null and (expires_at is null or expires_at > now());
  if not found or not private.is_active_member(l.owner) then
    return query select 'unavailable'::text, null::text[], null::boolean, null::uuid, null::text, null::text, null::text, null::text, null::text, null::text[], null::uuid, null::timestamptz, null::text; return;
  end if;
  select * into v from public.outfit_versions where outfit = l.outfit and kind = 'published';
  if not found then
    return query select 'unavailable'::text, null::text[], null::boolean, null::uuid, null::text, null::text, null::text, null::text, null::text, null::text[], null::uuid, null::timestamptz, null::text; return;
  end if;
  -- a preview that no longer matches the garments or the renderer is never served: the visitor sees a refresh state instead
  select a.main_key into k from public.image_assets a where a.owner = v.owner and a.id = v.preview_asset and a.state = 'active';
  if k is null or v.preview_snapshot is distinct from private.garment_images(v.id) or v.preview_renderer is distinct from private.preview_renderer() then
    return query select 'refreshing'::text, null::text[], null::boolean, null::uuid, null::text, null::text, null::text, null::text, null::text, null::text[], null::uuid, null::timestamptz, null::text; return;
  end if;
  return query select 'ready'::text, l.fields, l.allow_download, v.id, v.ratio, v.title, v.description, v.mood, v.occasion, v.seasons, v.preview_asset, v.published_at, k;
end $$;

-- The projection. Built key by key from the link's own field list: a field that is not enabled is never read into the result.
create or replace function public.resolve_share(p_digest text, p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t record; f text[]; out jsonb; g jsonb;
begin
  select * into t from private.share_target(p_digest, p_client);
  if t.state <> 'ready' then return jsonb_build_object('state', t.state); end if;
  f := t.fields;
  out := jsonb_build_object('state', 'ready', 'ratio', t.ratio, 'download', t.allow_download,
    'stamp', left(encode(sha256(convert_to(t.preview_asset::text || t.published_at::text, 'utf8')), 'hex'), 16));
  if 'name' = any(f) then out := out || jsonb_build_object('name', t.title); end if;
  if 'description' = any(f) then out := out || jsonb_build_object('description', t.description); end if;
  if 'mood' = any(f) then out := out || jsonb_build_object('mood', t.mood); end if;
  if 'occasion' = any(f) then out := out || jsonb_build_object('occasion', t.occasion); end if;
  if 'seasons' = any(f) then out := out || jsonb_build_object('seasons', to_jsonb(t.seasons)); end if;
  if 'tags' = any(f) then
    out := out || jsonb_build_object('tags', coalesce((select jsonb_agg(g2.label order by g2.label) from public.outfit_tags ot
      join public.tags g2 on g2.owner = ot.owner and g2.id = ot.tag_id where ot.version = t.version), '[]'::jsonb));
  end if;
  if f && array['garment_names', 'brands', 'sizes'] then
    select coalesce(jsonb_agg(e order by z) filter (where e <> '{}'::jsonb), '[]'::jsonb) into g from (
      select i.z,
        (case when 'garment_names' = any(f) and c.name is not null then jsonb_build_object('name', c.name) else '{}'::jsonb end)
        || (case when 'brands' = any(f) and c.brand is not null then jsonb_build_object('brand', c.brand) else '{}'::jsonb end)
        || (case when 'sizes' = any(f) and c.size is not null then jsonb_build_object('size', c.size) else '{}'::jsonb end) as e
      from public.outfit_items i join public.clothing_items c on c.owner = i.owner and c.id = i.clothing_id where i.version = t.version) x;
    out := out || jsonb_build_object('garments', g);
  end if;
  return out;
end $$;

-- The checked image: the storage key of the current, verified preview, or why there is none.
create or replace function public.resolve_share_image(p_digest text, p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  select * into t from private.share_target(p_digest, p_client);
  if t.state <> 'ready' then return jsonb_build_object('state', t.state); end if;
  return jsonb_build_object('state', 'ready', 'key', t.preview_key);
end $$;

revoke all on function private.live_links(uuid), private.sync_links(), private.share_allow(text, integer), private.share_target(text, text),
  public.create_share_link(uuid, text, text[], boolean, timestamptz), public.revoke_share_link(uuid),
  public.resolve_share(text, text), public.resolve_share_image(text, text) from public, anon, authenticated;
grant execute on function public.create_share_link(uuid, text, text[], boolean, timestamptz), public.revoke_share_link(uuid) to authenticated;
grant execute on function public.resolve_share(text, text), public.resolve_share_image(text, text) to service_role;
