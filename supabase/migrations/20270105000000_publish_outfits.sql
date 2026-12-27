-- Publication (ADR 0008): promote a draft atomically together with a preview prepared for exactly that draft.
-- A preview is a stored image like any other: same reservation, byte accounting and deletion lifecycle as a garment image.

alter table public.image_assets add column kind text not null default 'item' check (kind in ('item', 'preview'));
alter table public.reservations
  add column outfit_id uuid,
  add column outfit_revision integer,
  add column preview_assets uuid[],   -- ordered garment images the preview was rendered from
  add column renderer_version integer,
  add column published boolean not null default false;

alter table public.outfit_versions drop column preview_key;
alter table public.outfit_versions
  add column preview_asset uuid,
  add column preview_snapshot uuid[], -- ordered garment images the published preview shows
  add column preview_renderer integer,  -- version of the renderer that made the preview
  add column published_at timestamptz,
  add foreign key (owner, preview_asset) references public.image_assets (owner, id),
  add check ((kind = 'published') = (published_at is not null));
create index outfit_versions_preview_idx on public.outfit_versions (preview_asset) where preview_asset is not null;

-- ---------------------------------------------------------------- preview lifecycle
-- The renderer the client uses to draw previews. Raising it makes every older preview outdated and refuses new ones from old clients.
create or replace function private.preview_renderer() returns integer language sql immutable set search_path = '' as $$ select 1 $$;

-- Frees a preview logically: the owner's charge ends now, the objects are deleted by the asset cleanup that follows.
create or replace function private.retire_preview(uid uuid, asset uuid) returns void language plpgsql set search_path = '' as $$
declare a public.image_assets%rowtype;
begin
  update public.image_assets set state = 'pending_delete' where owner = uid and id = asset and kind = 'preview' and state = 'active'
    returning * into a;
  if found then
    update public.usage set stored_bytes = greatest(0, stored_bytes - (a.main_bytes + a.thumb_bytes)), revision = revision + 1 where user_id = uid;
  end if;
end $$;

-- A preview that was uploaded but never published (the member left, or publication was refused) is retired after an hour.
create or replace function private.sweep_orphan_previews(uid uuid) returns void language plpgsql set search_path = '' as $$
declare a record;
begin
  for a in select id from public.image_assets p
    where p.owner = uid and p.kind = 'preview' and p.state = 'active' and p.created_at < now() - interval '1 hour'
      and not exists (select 1 from public.outfit_versions v where v.owner = uid and v.preview_asset = p.id)
  loop
    perform private.retire_preview(uid, a.id);
  end loop;
end $$;

-- The same sweep for every owner, run by the scheduled asset cleanup, so an abandoned preview is retired even if its owner never returns.
create or replace function private.sweep_all_orphan_previews(p_limit integer default 100) returns void language plpgsql set search_path = '' as $$
declare a record;
begin
  for a in select p.owner, p.id from public.image_assets p
    where p.kind = 'preview' and p.state = 'active' and p.created_at < now() - interval '1 hour'
      and not exists (select 1 from public.outfit_versions v where v.owner = p.owner and v.preview_asset = p.id)
    order by p.created_at limit p_limit
  loop
    perform private.retire_preview(a.owner, a.id);
  end loop;
end $$;

-- Ordered garment images of a version: what a preview of it would be rendered from.
create or replace function private.garment_images(ver uuid) returns uuid[] language sql stable set search_path = '' as $$
  select array_agg(c.image_id order by i.z) from public.outfit_items i
  join public.clothing_items c on c.owner = i.owner and c.id = i.clothing_id where i.version = ver
$$;

create or replace function public.reserve_preview(uid uuid, op_key uuid, p_outfit uuid, p_revision integer, p_renderer integer, p_main_bytes integer, p_thumb_bytes integer,
  ttl interval default interval '15 minutes')
returns public.reservations language plpgsql security definer set search_path = '' as $$
declare
  g public.global_capacity%rowtype; u public.usage%rowtype; q public.user_quotas%rowtype; r public.reservations%rowtype;
  o public.outfits%rowtype; dv uuid; imgs uuid[]; physical bigint := p_main_bytes + p_thumb_bytes; rid uuid := gen_random_uuid();
begin
  if not private.is_active_member(uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_main_bytes not between 1 and 512000 or p_thumb_bytes not between 1 and 102400 then
    raise exception 'invalid_image' using errcode = 'P0001';
  end if;
  if p_renderer is distinct from private.preview_renderer() then raise exception 'renderer_outdated' using errcode = 'P0001'; end if;
  select * into g from public.global_capacity where singleton for update;
  select * into u from public.usage where user_id = uid for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into q from public.user_quotas where user_id = uid;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into r from public.reservations where owner = uid and operation_key = op_key;
  if found then
    if r.outfit_id is distinct from p_outfit or r.outfit_revision is distinct from p_revision or r.renderer_version is distinct from p_renderer then
      raise exception 'operation_conflict' using errcode = 'P0001';
    end if;
    return r; -- replay: never double charge
  end if;

  select * into o from public.outfits where id = p_outfit and owner = uid;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if o.revision <> p_revision then raise exception 'stale' using errcode = 'P0001'; end if;
  select id into dv from public.outfit_versions where outfit = p_outfit and kind = 'draft';
  if dv is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  imgs := private.garment_images(dv);
  if imgs is null or exists (select 1 from unnest(imgs) x where x is null) then raise exception 'invalid_reference' using errcode = 'P0001'; end if;

  if (select count(*) from public.reservations where owner = uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  perform private.sweep_orphan_previews(uid);
  select * into u from public.usage where user_id = uid;
  -- A preview takes no item slot, only bytes: the owner's and the shared ceiling.
  if u.stored_bytes + u.reserved_bytes + physical > q.max_bytes then raise exception 'byte_limit' using errcode = 'P0001'; end if;
  if g.stored_bytes + g.reserved_bytes + physical > g.max_bytes then raise exception 'global_limit' using errcode = 'P0001'; end if;

  insert into public.reservations (id, owner, operation_key, reserved_items, personal_bytes, physical_bytes, main_bytes, thumb_bytes,
    main_key, thumb_key, expires_at, outfit_id, outfit_revision, renderer_version, preview_assets)
  values (rid, uid, op_key, 0, physical, physical, p_main_bytes, p_thumb_bytes,
    uid::text || '/' || rid::text || '/main.webp', uid::text || '/' || rid::text || '/thumb.webp', now() + ttl, p_outfit, p_revision, p_renderer, imgs)
  returning * into r;
  update public.usage set reserved_bytes = reserved_bytes + physical, revision = revision + 1 where user_id = uid;
  update public.global_capacity set reserved_bytes = reserved_bytes + physical where singleton;
  return r;
end $$;

create or replace function public.finalize_preview(uid uuid, op_key uuid, p_main_bytes integer, p_thumb_bytes integer,
  p_width integer, p_height integer, p_thumb_width integer, p_thumb_height integer, p_has_alpha boolean, p_encoded_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.reservations%rowtype;
begin
  if not private.is_active_member(uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform 1 from public.global_capacity where singleton for update;
  perform 1 from public.usage where user_id = uid for update;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public.reservations where owner = uid and operation_key = op_key for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if r.outfit_id is null then raise exception 'invalid_state' using errcode = 'P0001'; end if; -- not a preview reservation
  if r.state = 'committed' then return jsonb_build_object('asset_id', r.asset_id, 'replayed', true); end if;
  if r.state <> 'reserved' or r.expires_at < now() then raise exception 'reservation_expired' using errcode = 'P0001'; end if;
  if r.main_bytes <> p_main_bytes or r.thumb_bytes <> p_thumb_bytes then raise exception 'size_mismatch' using errcode = 'P0001'; end if;

  insert into public.image_assets (id, owner, main_key, thumb_key, width, height, thumb_width, thumb_height, main_bytes, thumb_bytes,
    has_alpha, source_hash, encoded_hash, kind)
  values (r.id, uid, r.main_key, r.thumb_key, p_width, p_height, p_thumb_width, p_thumb_height, p_main_bytes, p_thumb_bytes,
    p_has_alpha, p_encoded_hash, p_encoded_hash, 'preview');
  update public.usage set stored_bytes = stored_bytes + r.personal_bytes, reserved_bytes = reserved_bytes - r.physical_bytes, revision = revision + 1
    where user_id = uid;
  update public.global_capacity set stored_bytes = stored_bytes + r.physical_bytes, reserved_bytes = reserved_bytes - r.physical_bytes where singleton;
  update public.reservations set state = 'committed', asset_id = r.id where id = r.id;
  return jsonb_build_object('asset_id', r.id, 'replayed', false);
end $$;

-- ---------------------------------------------------------------- publish
-- Promotes the draft, with its preview, in one transaction. Fails closed: if the draft changed after the preview was
-- prepared, or a garment image was replaced since, nothing is published and the member prepares a new preview.
create or replace function public.publish_outfit(p_outfit uuid, p_expected integer, p_preview_op uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); o public.outfits%rowtype; dv uuid; pv uuid; t text; r public.reservations%rowtype;
  old_asset uuid; imgs uuid[]; rev integer;
begin
  perform 1 from public.usage where user_id = uid for update;
  select * into o from public.outfits where id = p_outfit and owner = uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  select * into r from public.reservations where owner = uid and operation_key = p_preview_op for update;
  if not found or r.outfit_id is distinct from p_outfit or r.state <> 'committed' then raise exception 'conflict' using errcode = 'P0001'; end if;
  -- A retried publication whose answer was lost reports the revision it produced.
  if r.published then
    if o.revision = r.outfit_revision + 1 then return o.revision; end if;
    raise exception 'stale' using errcode = 'P0001';
  end if;
  if o.revision <> p_expected then raise exception 'stale' using errcode = 'P0001'; end if;
  if r.outfit_revision <> p_expected then raise exception 'conflict' using errcode = 'P0001'; end if;

  select id, title into dv, t from public.outfit_versions where outfit = p_outfit and kind = 'draft' for update;
  if dv is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  if t is null or btrim(t) = '' then raise exception 'name_required' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.outfit_items where version = dv) then raise exception 'invalid_composition' using errcode = 'P0001'; end if;
  imgs := private.garment_images(dv);
  if imgs is distinct from r.preview_assets or r.renderer_version is distinct from private.preview_renderer() then
    raise exception 'conflict' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.image_assets where owner = uid and id = r.asset_id and state = 'active') then
    raise exception 'conflict' using errcode = 'P0001';
  end if;

  select id, preview_asset into pv, old_asset from public.outfit_versions where outfit = p_outfit and kind = 'published' for update;
  if pv is not null then
    delete from public.outfit_versions where id = pv; -- layers and tags go with it
    if old_asset is not null then perform private.retire_preview(uid, old_asset); end if;
  end if;
  update public.outfit_versions set kind = 'published', preview_asset = r.asset_id, preview_snapshot = imgs, preview_renderer = r.renderer_version, published_at = now(), updated_at = now()
    where id = dv;
  rev := o.revision + 1;
  update public.outfits set revision = rev, updated_at = now() where id = p_outfit;
  if pv is null then update public.usage set outfit_count = outfit_count + 1, revision = revision + 1 where user_id = uid; end if;
  update public.reservations set published = true where id = r.id;
  return rev;
end $$;

-- ---------------------------------------------------------------- reading (previews added)
create or replace function private.version_doc(ver uuid) returns jsonb language sql stable set search_path = '' set extra_float_digits = 1 as $$
  select jsonb_build_object(
    'composition', jsonb_build_object(
      'schemaVersion', 1, 'aspectRatio', v.ratio, 'background', v.background,
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'clothingId', i.clothing_id, 'centerX', i.center_x, 'centerY', i.center_y, 'width', i.width, 'height', i.height,
          'rotation', i.rotation, 'flipX', i.flip_x, 'zIndex', i.z) order by i.z)
        from public.outfit_items i where i.version = v.id), '[]'::jsonb)),
    'meta', jsonb_build_object(
      'title', v.title, 'description', v.description, 'mood', v.mood, 'occasion', v.occasion, 'seasons', to_jsonb(v.seasons),
      'favorite', v.favorite,
      'tagIds', coalesce((select jsonb_agg(t.tag_id order by t.tag_id) from public.outfit_tags t where t.version = v.id), '[]'::jsonb)),
    'previewKey', (select a.main_key from public.image_assets a where a.owner = v.owner and a.id = v.preview_asset),
    'previewThumbKey', (select a.thumb_key from public.image_assets a where a.owner = v.owner and a.id = v.preview_asset),
    'previewStale', v.kind = 'published' and (v.preview_snapshot is distinct from private.garment_images(v.id) or v.preview_renderer is distinct from private.preview_renderer()),
    'updatedAt', v.updated_at, 'publishedAt', v.published_at)
  from public.outfit_versions v where v.id = ver
$$;

drop function public.list_outfits(text, boolean, text, uuid, integer);
create function public.list_outfits(
  p_view text default 'published', p_favorite boolean default null, p_cursor_key text default null, p_cursor_id uuid default null, p_limit integer default 25)
returns table (id uuid, revision integer, title text, favorite boolean, ratio text, background text, preview_thumb_key text, preview_stale boolean,
  layer_count integer, has_draft boolean, has_published boolean, updated_at timestamptz, cursor_key text)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_member();
begin
  if p_view not in ('published', 'drafts') then raise exception 'invalid_selection' using errcode = 'P0001'; end if;
  return query
    select o.id, o.revision, v.title, v.favorite, v.ratio, v.background,
      (select a.thumb_key from public.image_assets a where a.owner = v.owner and a.id = v.preview_asset),
      v.kind = 'published' and (v.preview_snapshot is distinct from private.garment_images(v.id) or v.preview_renderer is distinct from private.preview_renderer()),
      (select count(*)::integer from public.outfit_items i where i.version = v.id),
      exists (select 1 from public.outfit_versions x where x.outfit = o.id and x.kind = 'draft'),
      exists (select 1 from public.outfit_versions x where x.outfit = o.id and x.kind = 'published'),
      v.updated_at, v.updated_at::text
    from public.outfit_versions v join public.outfits o on o.owner = v.owner and o.id = v.outfit
    where v.owner = uid and v.kind = case p_view when 'drafts' then 'draft' else 'published' end
      and (p_favorite is null or v.favorite = p_favorite)
      and (p_cursor_id is null or (v.updated_at, o.id) < (p_cursor_key::timestamptz, p_cursor_id))
    order by v.updated_at desc, o.id desc
    limit greatest(1, least(p_limit, 100)) + 1;
end $$;

-- The scheduled asset cleanup first retires abandoned previews of every owner, then claims what is waiting for deletion.
create or replace function public.claim_pending_assets(p_limit integer default 20, lease interval default interval '2 minutes')
returns table (id uuid, owner uuid, main_key text, thumb_key text, main_bytes integer, thumb_bytes integer)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.sweep_all_orphan_previews();
  return query
  with c as (
    select a.id from public.image_assets a
    where a.state = 'pending_delete' and (a.delete_lease_until is null or a.delete_lease_until < now())
    order by a.created_at limit greatest(1, least(p_limit, 100)) for update skip locked)
  update public.image_assets a set delete_lease_until = now() + lease, delete_attempts = a.delete_attempts + 1
  from c where a.id = c.id
  returning a.id, a.owner, a.main_key, a.thumb_key, a.main_bytes, a.thumb_bytes;
end $$;

-- Deleting an outfit also retires its published preview.
create or replace function public.delete_outfit(p_outfit uuid, p_expected integer) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); o public.outfits%rowtype; pv uuid; asset uuid;
begin
  perform 1 from public.usage where user_id = uid for update;
  select * into o from public.outfits where id = p_outfit and owner = uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if o.revision <> p_expected then raise exception 'stale' using errcode = 'P0001'; end if;
  select id, preview_asset into pv, asset from public.outfit_versions where outfit = p_outfit and kind = 'published';
  if pv is not null then
    update public.usage set outfit_count = greatest(0, outfit_count - 1) where user_id = uid;
  end if;
  delete from public.outfits where id = p_outfit;
  if asset is not null then perform private.retire_preview(uid, asset); end if;
end $$;

revoke all on function private.retire_preview(uuid, uuid), private.sweep_orphan_previews(uuid), private.sweep_all_orphan_previews(integer),
  private.garment_images(uuid), private.preview_renderer(), public.claim_pending_assets(integer, interval),
  public.reserve_preview(uuid, uuid, uuid, integer, integer, integer, integer, interval),
  public.finalize_preview(uuid, uuid, integer, integer, integer, integer, integer, integer, boolean, text),
  public.publish_outfit(uuid, integer, uuid), public.list_outfits(text, boolean, text, uuid, integer),
  public.delete_outfit(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_pending_assets(integer, interval),
  public.reserve_preview(uuid, uuid, uuid, integer, integer, integer, integer, interval),
  public.finalize_preview(uuid, uuid, integer, integer, integer, integer, integer, integer, boolean, text) to service_role;
grant execute on function public.publish_outfit(uuid, integer, uuid), public.list_outfits(text, boolean, text, uuid, integer),
  public.delete_outfit(uuid, integer) to authenticated;
