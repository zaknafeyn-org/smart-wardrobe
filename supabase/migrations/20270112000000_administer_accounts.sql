-- Phase 12a: administration (openspec operations). Admins act only through these audited functions; no table write grants.
-- Nothing here reads wardrobe content: members are listed by identifiers, role, status, limits and counters.

-- The admin lock serializes every change that can alter who is an active admin. The caller's own admin status is
-- checked after the lock is held, so two admins demoting each other cannot both pass.
create or replace function private.require_admin(lock_admins boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if lock_admins then perform pg_advisory_xact_lock(hashtextextended('admin-membership', 0)); end if;
  if not private.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return auth.uid();
end $$;
revoke all on function private.require_admin(boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------- allowlist
create or replace function public.admin_add_allowlist(p_email text, p_role text default 'user') returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_admin(); mail text := private.normalize_email(p_email);
begin
  if mail is null or position('@' in mail) < 2 or char_length(mail) > 254 then raise exception 'invalid_email' using errcode = '22023'; end if;
  if p_role not in ('user', 'admin') then raise exception 'invalid_role' using errcode = '22023'; end if;
  insert into public.allowlist (email_normalized, initial_role, added_by) values (mail, p_role, uid)
    on conflict (email_normalized) do update set initial_role = excluded.initial_role;
  insert into public.audit_events (actor, action, target, details) values (uid, 'allowlist.added', mail, jsonb_build_object('role', p_role));
end $$;

-- Removing an entry stops future admission only. An existing member stays; suspension is a separate act.
create or replace function public.admin_remove_allowlist(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_admin(); mail text := private.normalize_email(p_email);
begin
  delete from public.allowlist where email_normalized = mail;
  if found then
    insert into public.audit_events (actor, action, target) values (uid, 'allowlist.removed', mail);
  end if;
end $$;

-- ---------------------------------------------------------------- limits
create or replace function public.admin_set_quota(p_user uuid, p_items integer, p_bytes bigint, p_outfits integer, p_links integer) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_admin(); old public.user_quotas%rowtype;
begin
  if p_items is null or p_bytes is null or p_outfits is null or p_links is null
     or p_items < 0 or p_bytes < 0 or p_outfits < 0 or p_links < 0 then
    raise exception 'invalid_limit' using errcode = '22023';
  end if;
  select * into old from public.user_quotas where user_id = p_user for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  -- A reduction keeps existing content; it only blocks growth in the exceeded dimension.
  update public.user_quotas set max_items = p_items, max_bytes = p_bytes, max_outfits = p_outfits, max_links = p_links, revision = revision + 1
    where user_id = p_user;
  insert into public.audit_events (actor, action, target, details) values (uid, 'quota.set', p_user::text, jsonb_build_object(
    'from', jsonb_build_object('items', old.max_items, 'bytes', old.max_bytes, 'outfits', old.max_outfits, 'links', old.max_links),
    'to', jsonb_build_object('items', p_items, 'bytes', p_bytes, 'outfits', p_outfits, 'links', p_links)));
end $$;

-- Defaults are copied at activation, so a change reaches only members activated afterwards.
create or replace function public.admin_set_defaults(p_items integer, p_bytes bigint, p_outfits integer, p_links integer) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_admin(); old public.quota_defaults%rowtype;
begin
  if p_items is null or p_bytes is null or p_outfits is null or p_links is null
     or p_items < 0 or p_bytes < 0 or p_outfits < 0 or p_links < 0 then
    raise exception 'invalid_limit' using errcode = '22023';
  end if;
  select * into old from public.quota_defaults where singleton for update;
  update public.quota_defaults set max_items = p_items, max_bytes = p_bytes, max_outfits = p_outfits, max_links = p_links, revision = revision + 1
    where singleton;
  insert into public.audit_events (actor, action, target, details) values (uid, 'defaults.set', 'new-members', jsonb_build_object(
    'from', jsonb_build_object('items', old.max_items, 'bytes', old.max_bytes, 'outfits', old.max_outfits, 'links', old.max_links),
    'to', jsonb_build_object('items', p_items, 'bytes', p_bytes, 'outfits', p_outfits, 'links', p_links)));
end $$;

create or replace function public.admin_set_global(p_items integer, p_bytes bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_admin(); old public.global_capacity%rowtype;
begin
  if p_items is null or p_bytes is null or p_items < 0 or p_bytes < 0 then raise exception 'invalid_limit' using errcode = '22023'; end if;
  select * into old from public.global_capacity where singleton for update; -- same lock order as uploads: global first
  update public.global_capacity set max_items = p_items, max_bytes = p_bytes where singleton;
  insert into public.audit_events (actor, action, target, details) values (uid, 'capacity.set', 'global', jsonb_build_object(
    'from', jsonb_build_object('items', old.max_items, 'bytes', old.max_bytes), 'to', jsonb_build_object('items', p_items, 'bytes', p_bytes)));
end $$;

-- ---------------------------------------------------------------- role and status
create or replace function public.admin_set_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_admin(true); m public.memberships%rowtype;
begin
  if p_role not in ('user', 'admin') then raise exception 'invalid_role' using errcode = '22023'; end if;
  if p_user = uid then raise exception 'self_change' using errcode = 'P0001'; end if;
  select * into m from public.memberships where user_id = p_user for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if m.status = 'deleting' then raise exception 'not_active' using errcode = 'P0001'; end if;
  if m.role = p_role then return; end if;
  if m.role = 'admin' and not exists (select 1 from public.memberships where role = 'admin' and status = 'active' and user_id <> p_user) then
    raise exception 'last_admin' using errcode = 'P0001';
  end if;
  update public.memberships set role = p_role where user_id = p_user;
  insert into public.audit_events (actor, action, target, details) values (uid, 'role.changed', p_user::text,
    jsonb_build_object('from', m.role, 'to', p_role));
end $$;

create or replace function public.admin_set_status(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_admin(true); m public.memberships%rowtype;
begin
  if p_status not in ('active', 'suspended') then raise exception 'invalid_status' using errcode = '22023'; end if;
  if p_user = uid then raise exception 'self_change' using errcode = 'P0001'; end if;
  select * into m from public.memberships where user_id = p_user for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if m.status = 'deleting' then raise exception 'not_active' using errcode = 'P0001'; end if;
  if m.status = p_status then return; end if;
  if p_status = 'suspended' and m.role = 'admin'
     and not exists (select 1 from public.memberships where role = 'admin' and status = 'active' and user_id <> p_user) then
    raise exception 'last_admin' using errcode = 'P0001';
  end if;
  update public.memberships set status = p_status where user_id = p_user; -- the trigger ends sessions on leaving 'active'
  insert into public.audit_events (actor, action, target, details) values (uid,
    case when p_status = 'suspended' then 'membership.suspended' else 'membership.reactivated' end, p_user::text, '{}'::jsonb);
end $$;

-- ---------------------------------------------------------------- reading
-- Identifiers, role, status, limits and counters only. Never names of garments, previews, outfits, links or notes.
create or replace function public.admin_members() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
      'userId', m.user_id, 'email', p.email_normalized, 'firstName', p.first_name, 'lastName', p.last_name,
      'role', m.role, 'status', m.status, 'source', m.source, 'activatedAt', m.activated_at,
      'limits', jsonb_build_object('items', q.max_items, 'bytes', q.max_bytes, 'outfits', q.max_outfits, 'links', q.max_links),
      'usage', jsonb_build_object('items', u.item_count, 'bytes', u.stored_bytes, 'outfits', u.outfit_count, 'links', u.active_links))
    order by m.activated_at, m.user_id)
    from public.memberships m
    join public.profiles p on p.user_id = m.user_id
    join public.user_quotas q on q.user_id = m.user_id
    join public.usage u on u.user_id = m.user_id), '[]'::jsonb);
end $$;

create or replace function public.admin_capacity() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.global_capacity%rowtype; d public.quota_defaults%rowtype;
begin
  perform private.require_admin();
  select * into g from public.global_capacity where singleton;
  select * into d from public.quota_defaults where singleton;
  return jsonb_build_object(
    'global', jsonb_build_object('maxItems', g.max_items, 'maxBytes', g.max_bytes, 'storedItems', g.stored_items,
      'storedBytes', g.stored_bytes, 'reservedItems', g.reserved_items, 'reservedBytes', g.reserved_bytes),
    'defaults', jsonb_build_object('items', d.max_items, 'bytes', d.max_bytes, 'outfits', d.max_outfits, 'links', d.max_links));
end $$;

create or replace function public.admin_audit(p_limit integer default 50, p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'at', a.created_at, 'action', a.action, 'target', a.target,
      'actor', ap.email_normalized, 'details', a.details) order by a.id desc)
    from (select * from public.audit_events where p_before is null or id < p_before order by id desc limit greatest(1, least(coalesce(p_limit, 50), 200))) a
    left join public.profiles ap on ap.user_id = a.actor), '[]'::jsonb);
end $$;

revoke all on function public.admin_add_allowlist(text, text), public.admin_remove_allowlist(text),
  public.admin_set_quota(uuid, integer, bigint, integer, integer), public.admin_set_defaults(integer, bigint, integer, integer),
  public.admin_set_global(integer, bigint), public.admin_set_role(uuid, text), public.admin_set_status(uuid, text),
  public.admin_members(), public.admin_capacity(), public.admin_audit(integer, bigint) from public, anon;
grant execute on function public.admin_add_allowlist(text, text), public.admin_remove_allowlist(text),
  public.admin_set_quota(uuid, integer, bigint, integer, integer), public.admin_set_defaults(integer, bigint, integer, integer),
  public.admin_set_global(integer, bigint), public.admin_set_role(uuid, text), public.admin_set_status(uuid, text),
  public.admin_members(), public.admin_capacity(), public.admin_audit(integer, bigint) to authenticated;
