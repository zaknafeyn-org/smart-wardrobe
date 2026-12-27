-- Phase 5: private images, reservations and capacity accounting (ADR 0004, 0006, 0009).
-- Reserve, finalize, claim and release are service-role only: sizes and keys are never client-declared.

create table public.global_capacity (
  singleton boolean primary key default true check (singleton),
  max_items integer not null default 4000 check (max_items >= 0),
  max_bytes bigint not null default 838860800 check (max_bytes >= 0), -- 800 MiB of the 1 GiB free tier
  stored_items integer not null default 0 check (stored_items >= 0),
  stored_bytes bigint not null default 0 check (stored_bytes >= 0),
  reserved_items integer not null default 0 check (reserved_items >= 0),
  reserved_bytes bigint not null default 0 check (reserved_bytes >= 0)
);
insert into public.global_capacity default values;

create table public.image_assets (
  id uuid primary key,
  owner uuid not null references public.memberships (user_id) on delete cascade,
  main_key text not null unique,
  thumb_key text not null unique,
  width integer not null check (width between 1 and 1536),
  height integer not null check (height between 1 and 1536),
  thumb_width integer not null check (thumb_width between 1 and 384),
  thumb_height integer not null check (thumb_height between 1 and 384),
  main_bytes integer not null check (main_bytes between 1 and 512000),
  thumb_bytes integer not null check (thumb_bytes between 1 and 102400),
  has_alpha boolean not null,
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  encoded_hash text not null check (encoded_hash ~ '^[0-9a-f]{64}$'),
  state text not null default 'active' check (state in ('active', 'pending_delete')),
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  unique (owner, id),
  check (main_key like owner::text || '/%' and thumb_key like owner::text || '/%')
);
create index image_assets_owner_source_idx on public.image_assets (owner, source_hash);

create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.memberships (user_id) on delete cascade,
  operation_key uuid not null,
  state text not null default 'reserved' check (state in ('reserved', 'committed', 'cleaning', 'released')),
  reserved_items integer not null check (reserved_items >= 0),
  personal_bytes bigint not null check (personal_bytes >= 0), -- charged to the owner when committed
  physical_bytes bigint not null check (physical_bytes > 0),  -- staged in the bucket meanwhile
  main_bytes integer not null check (main_bytes > 0),
  thumb_bytes integer not null check (thumb_bytes > 0),
  main_key text not null unique,
  thumb_key text not null unique,
  asset_id uuid,
  item_id uuid,
  attempts integer not null default 0,
  lease_until timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (owner, operation_key)
);
create index reservations_expiry_idx on public.reservations (expires_at) where state in ('reserved', 'cleaning');

alter table public.clothing_items add column image_id uuid;
alter table public.clothing_items add foreign key (owner, image_id) references public.image_assets (owner, id);

alter table public.global_capacity enable row level security;
alter table public.image_assets enable row level security;
alter table public.reservations enable row level security;
revoke all on public.global_capacity, public.image_assets, public.reservations from anon, authenticated;
grant select on public.image_assets to authenticated;
create policy image_assets_owner_read on public.image_assets for select to authenticated
  using (owner = (select auth.uid()) and private.is_active_member());

-- Private bucket: WebP only, no client write policy of any kind. Reads are owner-prefix and active-member only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wardrobe', 'wardrobe', false, 512000, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = 512000, allowed_mime_types = array['image/webp'];

create policy wardrobe_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text and private.is_active_member());

-- ---------------------------------------------------------------- reserve
-- Lock order is always global row, then owner usage row.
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
  if found then return r; end if; -- replay: never double charge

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

-- ---------------------------------------------------------------- finalize
-- The caller has verified both objects through the Storage API; sizes must equal what was reserved.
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

-- ---------------------------------------------------------------- cleanup
-- Claims abandoned reservations (skip-locked, with a lease so a crashed cleaner is retried).
create or replace function public.claim_expired_reservations(p_limit integer default 20, lease interval default interval '2 minutes')
returns setof public.reservations language plpgsql security definer set search_path = '' as $$
begin
  return query
  with c as (
    select id from public.reservations
    where (state = 'reserved' and expires_at < now()) or (state = 'cleaning' and lease_until < now())
    order by expires_at limit greatest(1, least(p_limit, 100)) for update skip locked)
  update public.reservations r set state = 'cleaning', lease_until = now() + lease, attempts = r.attempts + 1
  from c where r.id = c.id returning r.*;
end $$;

-- Frees capacity. Called only after the caller confirmed through the Storage API that both objects are gone.
create or replace function public.release_reservation(res uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reservations%rowtype;
begin
  perform 1 from public.global_capacity where singleton for update;
  select * into r from public.reservations where id = res for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if r.state = 'released' then return; end if;
  if r.state <> 'cleaning' then raise exception 'invalid_state' using errcode = 'P0001'; end if;
  perform 1 from public.usage where user_id = r.owner for update;
  update public.usage set reserved_items = reserved_items - r.reserved_items, reserved_bytes = reserved_bytes - r.physical_bytes, revision = revision + 1
    where user_id = r.owner;
  update public.global_capacity set reserved_items = reserved_items - r.reserved_items, reserved_bytes = reserved_bytes - r.physical_bytes where singleton;
  update public.reservations set state = 'released', lease_until = null where id = res;
end $$;

revoke all on function public.reserve_upload(uuid, uuid, integer, integer, interval),
  public.finalize_upload(uuid, uuid, integer, integer, integer, integer, integer, integer, boolean, text, text, uuid, uuid, text),
  public.claim_expired_reservations(integer, interval), public.release_reservation(uuid) from public, anon, authenticated;
grant execute on function public.reserve_upload(uuid, uuid, integer, integer, interval),
  public.finalize_upload(uuid, uuid, integer, integer, integer, integer, integer, integer, boolean, text, text, uuid, uuid, text),
  public.claim_expired_reservations(integer, interval), public.release_reservation(uuid) to service_role;
