-- Replace an item's image keeping its id. Same reservation / staging / finalize / cleanup discipline as phase 5.
alter table public.reservations
  add column replaces_item_id uuid,
  add column replaces_asset_id uuid;
-- A replacement's personal charge is a signed difference (new minus old), charged at commit.
alter table public.reservations drop constraint reservations_personal_bytes_check;
alter table public.reservations add check (personal_bytes >= 0 or replaces_item_id is not null);

alter table public.image_assets
  add column delete_lease_until timestamptz,
  add column delete_attempts integer not null default 0;
create index image_assets_pending_idx on public.image_assets (delete_lease_until) where state = 'pending_delete';

-- Phase 5 functions, re-created with a guard: a replacement reservation must never be replayed or committed as a new item.
create or replace function public.reserve_upload(uid uuid, op_key uuid, p_main_bytes integer, p_thumb_bytes integer,
  ttl interval default interval '15 minutes')
returns public.reservations language plpgsql security definer set search_path = '' as $$
declare
  g public.global_capacity%rowtype; u public.usage%rowtype; q public.user_quotas%rowtype;
  r public.reservations%rowtype; physical bigint := p_main_bytes + p_thumb_bytes; rid uuid := gen_random_uuid();
begin
  if not private.is_active_member(uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_main_bytes not between 1 and 512000 or p_thumb_bytes not between 1 and 102400 then
    raise exception 'invalid_image' using errcode = 'P0001';
  end if;
  select * into g from public.global_capacity where singleton for update;
  select * into u from public.usage where user_id = uid for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if; -- fail closed: no counters, no upload
  select * into q from public.user_quotas where user_id = uid;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into r from public.reservations where owner = uid and operation_key = op_key;
  if found then
    -- A replacement's key can never be used as a new upload: that would skip the item limit and mis-charge bytes.
    if r.replaces_item_id is not null then raise exception 'operation_conflict' using errcode = 'P0001'; end if;
    return r; -- replay: never double charge
  end if;

  if (select count(*) from public.reservations where owner = uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- Positive growth is blocked in an exceeded dimension; a lowered quota never deletes content.
  if u.item_count + u.reserved_items + 1 > q.max_items then raise exception 'item_limit' using errcode = 'P0001'; end if;
  if u.stored_bytes + u.reserved_bytes + physical > q.max_bytes then raise exception 'byte_limit' using errcode = 'P0001'; end if;
  if g.stored_items + g.reserved_items + 1 > g.max_items
     or g.stored_bytes + g.reserved_bytes + physical > g.max_bytes then
    raise exception 'global_limit' using errcode = 'P0001';
  end if;

  insert into public.reservations (id, owner, operation_key, reserved_items, personal_bytes, physical_bytes, main_bytes, thumb_bytes,
    main_key, thumb_key, expires_at)
  values (rid, uid, op_key, 1, physical, physical, p_main_bytes, p_thumb_bytes,
    uid::text || '/' || rid::text || '/main.webp', uid::text || '/' || rid::text || '/thumb.webp', now() + ttl)
  returning * into r;
  update public.usage set reserved_items = reserved_items + 1, reserved_bytes = reserved_bytes + physical, revision = revision + 1 where user_id = uid;
  update public.global_capacity set reserved_items = reserved_items + 1, reserved_bytes = reserved_bytes + physical where singleton;
  return r;
end $$;

create or replace function public.finalize_upload(uid uuid, op_key uuid, p_main_bytes integer, p_thumb_bytes integer,
  p_width integer, p_height integer, p_thumb_width integer, p_thumb_height integer, p_has_alpha boolean,
  p_source_hash text, p_encoded_hash text, p_category uuid, p_subcategory uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.reservations%rowtype; item uuid := gen_random_uuid();
begin
  if not private.is_active_member(uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.global_capacity where singleton for update;
  perform 1 from public.usage where user_id = uid for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.reservations where owner = uid and operation_key = op_key for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if r.replaces_item_id is not null then raise exception 'invalid_state' using errcode = 'P0001'; end if; -- finalize it with finalize_replacement
  if r.state = 'committed' then return jsonb_build_object('item_id', r.item_id, 'asset_id', r.asset_id, 'replayed', true); end if;
  if r.state <> 'reserved' or r.expires_at < now() then raise exception 'reservation_expired' using errcode = 'P0001'; end if;
  if r.main_bytes <> p_main_bytes or r.thumb_bytes <> p_thumb_bytes then raise exception 'size_mismatch' using errcode = 'P0001'; end if;

  insert into public.image_assets (id, owner, main_key, thumb_key, width, height, thumb_width, thumb_height, main_bytes, thumb_bytes,
    has_alpha, source_hash, encoded_hash)
  values (r.id, uid, r.main_key, r.thumb_key, p_width, p_height, p_thumb_width, p_thumb_height, p_main_bytes, p_thumb_bytes,
    p_has_alpha, p_source_hash, p_encoded_hash);
  insert into public.clothing_items (id, owner, category_id, subcategory_id, name, image_id)
  values (item, uid, p_category, p_subcategory, nullif(btrim(coalesce(p_name, '')), ''), r.id);

  update public.usage set item_count = item_count + 1, stored_bytes = stored_bytes + r.personal_bytes,
    reserved_items = reserved_items - r.reserved_items, reserved_bytes = reserved_bytes - r.physical_bytes, revision = revision + 1
    where user_id = uid;
  update public.global_capacity set stored_items = stored_items + 1, stored_bytes = stored_bytes + r.physical_bytes,
    reserved_items = reserved_items - r.reserved_items, reserved_bytes = reserved_bytes - r.physical_bytes where singleton;
  update public.reservations set state = 'committed', asset_id = r.id, item_id = item where id = r.id;
  return jsonb_build_object('item_id', item, 'asset_id', r.id, 'replayed', false);
end $$;

create or replace function public.reserve_replacement(uid uuid, op_key uuid, p_item uuid, p_main_bytes integer, p_thumb_bytes integer,
  ttl interval default interval '15 minutes')
returns public.reservations language plpgsql security definer set search_path = '' as $$
declare
  g public.global_capacity%rowtype; u public.usage%rowtype; q public.user_quotas%rowtype; r public.reservations%rowtype;
  it public.clothing_items%rowtype; old_bytes bigint := 0; physical bigint := p_main_bytes + p_thumb_bytes; delta bigint;
  rid uuid := gen_random_uuid();
begin
  if not private.is_active_member(uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_main_bytes not between 1 and 512000 or p_thumb_bytes not between 1 and 102400 then
    raise exception 'invalid_image' using errcode = 'P0001';
  end if;
  select * into g from public.global_capacity where singleton for update;
  select * into u from public.usage where user_id = uid for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into q from public.user_quotas where user_id = uid;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into r from public.reservations where owner = uid and operation_key = op_key;
  if found then
    if r.replaces_item_id is distinct from p_item then raise exception 'operation_conflict' using errcode = 'P0001'; end if;
    return r; -- replay: never double charge
  end if;

  select * into it from public.clothing_items where id = p_item and owner = uid;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  select main_bytes + thumb_bytes into old_bytes from public.image_assets where owner = uid and id = it.image_id;
  delta := physical - coalesce(old_bytes, 0);

  if (select count(*) from public.reservations where owner = uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- Shrinking is always allowed, also over a lowered limit; only positive growth is blocked.
  if delta > 0 and u.stored_bytes + u.reserved_bytes + delta > q.max_bytes then raise exception 'byte_limit' using errcode = 'P0001'; end if;
  -- Both versions coexist physically until the old objects are deleted, so the whole new size counts here.
  if g.stored_bytes + g.reserved_bytes + physical > g.max_bytes then raise exception 'global_limit' using errcode = 'P0001'; end if;

  insert into public.reservations (id, owner, operation_key, reserved_items, personal_bytes, physical_bytes, main_bytes, thumb_bytes,
    main_key, thumb_key, expires_at, replaces_item_id, replaces_asset_id)
  values (rid, uid, op_key, 0, delta, physical, p_main_bytes, p_thumb_bytes,
    uid::text || '/' || rid::text || '/main.webp', uid::text || '/' || rid::text || '/thumb.webp', now() + ttl, p_item, it.image_id)
  returning * into r;
  update public.usage set reserved_bytes = reserved_bytes + physical, revision = revision + 1 where user_id = uid;
  update public.global_capacity set reserved_bytes = reserved_bytes + physical where singleton;
  return r;
end $$;

create or replace function public.finalize_replacement(uid uuid, op_key uuid, p_main_bytes integer, p_thumb_bytes integer,
  p_width integer, p_height integer, p_thumb_width integer, p_thumb_height integer, p_has_alpha boolean,
  p_source_hash text, p_encoded_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.reservations%rowtype; it public.clothing_items%rowtype;
begin
  if not private.is_active_member(uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.global_capacity where singleton for update;
  perform 1 from public.usage where user_id = uid for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.reservations where owner = uid and operation_key = op_key for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if r.replaces_item_id is null then raise exception 'invalid_state' using errcode = 'P0001'; end if;
  if r.state = 'committed' then return jsonb_build_object('item_id', r.item_id, 'asset_id', r.asset_id, 'replayed', true); end if;
  if r.state <> 'reserved' or r.expires_at < now() then raise exception 'reservation_expired' using errcode = 'P0001'; end if;
  if r.main_bytes <> p_main_bytes or r.thumb_bytes <> p_thumb_bytes then raise exception 'size_mismatch' using errcode = 'P0001'; end if;

  select * into it from public.clothing_items where id = r.replaces_item_id and owner = uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  -- Another replacement (or anything that swapped the image) won: change nothing, the staged objects expire.
  if it.image_id is distinct from r.replaces_asset_id then raise exception 'conflict' using errcode = 'P0001'; end if;

  insert into public.image_assets (id, owner, main_key, thumb_key, width, height, thumb_width, thumb_height, main_bytes, thumb_bytes,
    has_alpha, source_hash, encoded_hash)
  values (r.id, uid, r.main_key, r.thumb_key, p_width, p_height, p_thumb_width, p_thumb_height, p_main_bytes, p_thumb_bytes,
    p_has_alpha, p_source_hash, p_encoded_hash);
  update public.clothing_items set image_id = r.id where id = it.id; -- the touch trigger bumps revision and updated_at
  update public.image_assets set state = 'pending_delete' where owner = uid and id = r.replaces_asset_id;

  -- Personal charge moves now; global stored bytes keep the old objects until their deletion is confirmed.
  update public.usage set stored_bytes = stored_bytes + r.personal_bytes, reserved_bytes = reserved_bytes - r.physical_bytes, revision = revision + 1
    where user_id = uid;
  update public.global_capacity set stored_bytes = stored_bytes + r.physical_bytes, reserved_bytes = reserved_bytes - r.physical_bytes where singleton;
  update public.reservations set state = 'committed', asset_id = r.id, item_id = it.id where id = r.id;
  return jsonb_build_object('item_id', it.id, 'asset_id', r.id, 'replayed', false);
end $$;

-- Old images of replaced items, leased like abandoned reservations so a crashed cleaner is retried.
create or replace function public.claim_pending_assets(p_limit integer default 20, lease interval default interval '2 minutes')
returns table (id uuid, owner uuid, main_key text, thumb_key text, main_bytes integer, thumb_bytes integer)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with c as (
    select a.id from public.image_assets a
    where a.state = 'pending_delete' and (a.delete_lease_until is null or a.delete_lease_until < now())
    order by a.created_at limit greatest(1, least(p_limit, 100)) for update skip locked)
  update public.image_assets a set delete_lease_until = now() + lease, delete_attempts = a.delete_attempts + 1
  from c where a.id = c.id
  returning a.id, a.owner, a.main_key, a.thumb_key, a.main_bytes, a.thumb_bytes;
end $$;

-- Called only after the Storage API confirmed both objects are gone. Idempotent.
create or replace function public.release_asset(p_asset uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.image_assets%rowtype;
begin
  perform 1 from public.global_capacity where singleton for update;
  select * into a from public.image_assets where id = p_asset for update;
  if not found then return; end if;
  if a.state <> 'pending_delete' then raise exception 'invalid_state' using errcode = 'P0001'; end if;
  update public.global_capacity set stored_bytes = greatest(0, stored_bytes - (a.main_bytes + a.thumb_bytes)) where singleton;
  delete from public.image_assets where id = p_asset;
end $$;

revoke all on function public.reserve_replacement(uuid, uuid, uuid, integer, integer, interval),
  public.finalize_replacement(uuid, uuid, integer, integer, integer, integer, integer, integer, boolean, text, text),
  public.claim_pending_assets(integer, interval), public.release_asset(uuid) from public, anon, authenticated;
grant execute on function public.reserve_replacement(uuid, uuid, uuid, integer, integer, interval),
  public.finalize_replacement(uuid, uuid, integer, integer, integer, integer, integer, integer, boolean, text, text),
  public.claim_pending_assets(integer, interval), public.release_asset(uuid) to service_role;
