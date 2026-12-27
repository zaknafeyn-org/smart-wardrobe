-- Preview regeneration (Phase 9b): a stale publication gets a new preview without being republished.

alter table public.reservations add column preview_target text check (preview_target in ('draft', 'published'));

-- reserve_preview can now target the published version (its garment images) instead of the draft.
drop function public.reserve_preview(uuid, uuid, uuid, integer, integer, integer, integer, interval);
create or replace function public.reserve_preview(uid uuid, op_key uuid, p_outfit uuid, p_revision integer, p_renderer integer, p_main_bytes integer, p_thumb_bytes integer,
  ttl interval default interval '15 minutes', p_target text default 'draft')
returns public.reservations language plpgsql security definer set search_path = '' as $$
declare
  g public.global_capacity%rowtype; u public.usage%rowtype; q public.user_quotas%rowtype; r public.reservations%rowtype;
  o public.outfits%rowtype; dv uuid; imgs uuid[]; physical bigint := p_main_bytes + p_thumb_bytes; rid uuid := gen_random_uuid();
begin
  if not private.is_active_member(uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_target not in ('draft', 'published') then raise exception 'invalid_selection' using errcode = 'P0001'; end if;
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
    if r.outfit_id is distinct from p_outfit or r.outfit_revision is distinct from p_revision or r.renderer_version is distinct from p_renderer
       or coalesce(r.preview_target, 'draft') <> p_target then
      raise exception 'operation_conflict' using errcode = 'P0001';
    end if;
    return r; -- replay: never double charge
  end if;

  select * into o from public.outfits where id = p_outfit and owner = uid;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  -- A refresh of the publication's preview does not depend on the draft, so a draft saved meanwhile does not matter to it.
  if p_target = 'draft' and o.revision <> p_revision then raise exception 'stale' using errcode = 'P0001'; end if;
  select id into dv from public.outfit_versions where outfit = p_outfit and kind = p_target;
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
    main_key, thumb_key, expires_at, outfit_id, outfit_revision, renderer_version, preview_assets, preview_target)
  values (rid, uid, op_key, 0, physical, physical, p_main_bytes, p_thumb_bytes,
    uid::text || '/' || rid::text || '/main.webp', uid::text || '/' || rid::text || '/thumb.webp', now() + ttl, p_outfit, p_revision, p_renderer, imgs, p_target)
  returning * into r;
  update public.usage set reserved_bytes = reserved_bytes + physical, revision = revision + 1 where user_id = uid;
  update public.global_capacity set reserved_bytes = reserved_bytes + physical where singleton;
  return r;
end $$;

-- A preview reservation made for the draft can only publish the draft.
create or replace function public.publish_outfit(p_outfit uuid, p_expected integer, p_preview_op uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); o public.outfits%rowtype; dv uuid; pv uuid; t text; r public.reservations%rowtype;
  old_asset uuid; imgs uuid[]; rev integer;
begin
  perform 1 from public.usage where user_id = uid for update;
  select * into o from public.outfits where id = p_outfit and owner = uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  select * into r from public.reservations where owner = uid and operation_key = p_preview_op for update;
  if not found or r.outfit_id is distinct from p_outfit or r.state <> 'committed' or coalesce(r.preview_target, 'draft') <> 'draft' then raise exception 'conflict' using errcode = 'P0001'; end if;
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

-- Swaps the preview of the PUBLISHED version for one rendered from its current garment images. The composition, name,
-- publication time, outfit revision and outfit count do not change; the old preview is retired. Replay-safe. `p_published_at` is the
-- publication the preview was drawn from; a different one (a republication meanwhile) is refused.
create or replace function public.refresh_preview(p_outfit uuid, p_preview_op uuid, p_published_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); o public.outfits%rowtype; r public.reservations%rowtype; pv uuid; old_asset uuid; imgs uuid[]; pat timestamptz;
begin
  perform 1 from public.usage where user_id = uid for update;
  select * into o from public.outfits where id = p_outfit and owner = uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  select * into r from public.reservations where owner = uid and operation_key = p_preview_op for update;
  if not found or r.outfit_id is distinct from p_outfit or r.state <> 'committed' or r.preview_target is distinct from 'published' then
    raise exception 'conflict' using errcode = 'P0001';
  end if;
  if r.published then return; end if; -- a retried refresh whose answer was lost
  select id, preview_asset, published_at into pv, old_asset, pat from public.outfit_versions where outfit = p_outfit and kind = 'published' for update;
  if pv is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  -- The garment images do not identify a publication: the same garments can be republished in a new layout while this preview
  -- was being drawn. The publication it was drawn for is the one with this publication time.
  if pat is distinct from p_published_at then raise exception 'conflict' using errcode = 'P0001'; end if;
  imgs := private.garment_images(pv);
  -- The garment images changed again while the preview was being made: it would be wrong the moment it is shown.
  if imgs is distinct from r.preview_assets or r.renderer_version is distinct from private.preview_renderer() then
    raise exception 'conflict' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.image_assets where owner = uid and id = r.asset_id and state = 'active') then
    raise exception 'conflict' using errcode = 'P0001';
  end if;
  update public.outfit_versions set preview_asset = r.asset_id, preview_snapshot = imgs, preview_renderer = r.renderer_version where id = pv;
  if old_asset is not null then perform private.retire_preview(uid, old_asset); end if;
  update public.reservations set published = true where id = r.id;
end $$;

revoke all on function public.reserve_preview(uuid, uuid, uuid, integer, integer, integer, integer, interval, text),
  public.publish_outfit(uuid, integer, uuid), public.refresh_preview(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.reserve_preview(uuid, uuid, uuid, integer, integer, integer, integer, interval, text) to service_role;
grant execute on function public.publish_outfit(uuid, integer, uuid), public.refresh_preview(uuid, uuid, timestamptz) to authenticated;
