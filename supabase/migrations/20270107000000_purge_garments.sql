-- Permanent removal of an archived garment (Phase 9a): an impact preview and a purge that proves nothing changed since it.

-- A purge is replayed from this log when its answer was lost. Written and read only by the functions below.
create table public.purge_ops (
  owner uuid not null references public.memberships (user_id) on delete cascade,
  op_key uuid not null,
  item_id uuid not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (owner, op_key)
);
alter table public.purge_ops enable row level security;
revoke all on public.purge_ops from anon, authenticated;

-- What removing a garment would do, outfit by outfit, for both versions. The same function answers the preview and
-- re-derives the dependency set inside the purge, so the two can only differ when the data did.
--   delete_outfit      every version would be empty: the outfit goes
--   remove_publication the publication would be empty but the draft still has layers: the publication goes, the draft stays
--   discard_draft      only the draft would be empty: it goes, the publication stays
--   remove_layers      layers are removed and stacking is closed up
-- Sharing links do not exist yet (§11), so `links` is always empty.
create or replace function private.deletion_impact(uid uuid, p_item uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare it public.clothing_items%rowtype; o record; pub jsonb; dr jsonb; outcome text; list jsonb := '[]'::jsonb;
begin
  select * into it from public.clothing_items where id = p_item and owner = uid;
  if not found then return null; end if;
  for o in
    select ou.id, ou.revision from public.outfits ou
    where ou.owner = uid and exists (select 1 from public.outfit_items i join public.outfit_versions v on v.id = i.version
                                     where v.outfit = ou.id and i.clothing_id = p_item)
    order by ou.id
  loop
    select jsonb_build_object('layers', count(*), 'remaining', count(*) filter (where i.clothing_id <> p_item), 'title', max(v.title))
      into pub from public.outfit_versions v join public.outfit_items i on i.version = v.id where v.outfit = o.id and v.kind = 'published' group by v.id;
    select jsonb_build_object('layers', count(*), 'remaining', count(*) filter (where i.clothing_id <> p_item), 'title', max(v.title))
      into dr from public.outfit_versions v join public.outfit_items i on i.version = v.id where v.outfit = o.id and v.kind = 'draft' group by v.id;
    if pub is not null and (pub->>'remaining')::int = 0 then
      outcome := case when dr is null or (dr->>'remaining')::int = 0 then 'delete_outfit' else 'remove_publication' end;
    elsif dr is not null and (dr->>'remaining')::int = 0 then
      outcome := case when pub is null then 'delete_outfit' else 'discard_draft' end;
    else
      outcome := 'remove_layers';
    end if;
    list := list || jsonb_build_array(jsonb_build_object('id', o.id, 'revision', o.revision, 'published', pub, 'draft', dr, 'outcome', outcome));
    pub := null; dr := null;
  end loop;
  return jsonb_build_object('item', jsonb_build_object('id', it.id, 'revision', it.revision, 'archived', it.archived_at is not null, 'name', it.name),
    'outfits', list, 'links', '[]'::jsonb);
end $$;

create or replace function public.deletion_impact(p_item uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_member(); d jsonb := private.deletion_impact(uid, p_item);
begin
  if d is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  return d;
end $$;

create or replace function public.purge_item(p_item uuid, p_observed jsonb, p_op uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); prior jsonb; it public.clothing_items%rowtype; a public.image_assets%rowtype; d jsonb; o jsonb;
  removed uuid[] := '{}'; changed uuid[] := '{}'; oid uuid; ver record; pv uuid; res jsonb;
begin
  -- Lock order: global capacity, usage, the garment, then the affected outfits by id.
  perform 1 from public.global_capacity where singleton for update;
  perform 1 from public.usage where user_id = uid for update;
  select result into prior from public.purge_ops where owner = uid and op_key = p_op;
  if found then
    if (select item_id from public.purge_ops where owner = uid and op_key = p_op) <> p_item then raise exception 'operation_conflict' using errcode = 'P0001'; end if;
    return prior;
  end if;
  select * into it from public.clothing_items where id = p_item and owner = uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if it.archived_at is null then raise exception 'not_archived' using errcode = 'P0001'; end if;
  perform 1 from public.outfits ou where ou.owner = uid and exists (select 1 from public.outfit_items i join public.outfit_versions v on v.id = i.version
                                                                   where v.outfit = ou.id and i.clothing_id = p_item) order by ou.id for update;
  d := private.deletion_impact(uid, p_item);
  -- Anything that changed since the member looked (a layer added or removed, an outfit saved, the garment edited) stops the purge.
  if d is distinct from p_observed then raise exception 'impact_changed' using errcode = 'P0001'; end if;

  for o in select * from jsonb_array_elements(d->'outfits') loop
    oid := (o->>'id')::uuid;
    case o->>'outcome'
      when 'delete_outfit' then
        select preview_asset into pv from public.outfit_versions where outfit = oid and kind = 'published';
        if exists (select 1 from public.outfit_versions where outfit = oid and kind = 'published') then
          update public.usage set outfit_count = greatest(0, outfit_count - 1) where user_id = uid;
        end if;
        delete from public.outfits where id = oid;
        if pv is not null then perform private.retire_preview(uid, pv); end if;
        removed := removed || oid;
      when 'remove_publication' then
        select preview_asset into pv from public.outfit_versions where outfit = oid and kind = 'published';
        delete from public.outfit_versions where outfit = oid and kind = 'published';
        update public.usage set outfit_count = greatest(0, outfit_count - 1) where user_id = uid;
        if pv is not null then perform private.retire_preview(uid, pv); end if;
        changed := changed || oid;
      when 'discard_draft' then
        delete from public.outfit_versions where outfit = oid and kind = 'draft';
        changed := changed || oid;
      else
        changed := changed || oid;
    end case;
    if o->>'outcome' <> 'delete_outfit' then
      -- Remove the layers and close up the stacking in every version that survives.
      delete from public.outfit_items where owner = uid and clothing_id = p_item and version in (select id from public.outfit_versions where outfit = oid);
      for ver in select id from public.outfit_versions where outfit = oid loop
        with old as (delete from public.outfit_items where version = ver.id returning *)
        insert into public.outfit_items (owner, version, clothing_id, center_x, center_y, width, height, rotation, flip_x, z)
          select owner, version, clothing_id, center_x, center_y, width, height, rotation, flip_x, (row_number() over (order by z) - 1)::integer from old;
        update public.outfit_versions set updated_at = now() where id = ver.id;
      end loop;
      update public.outfits set revision = revision + 1, updated_at = now() where id = oid;
    end if;
  end loop;

  -- The garment and its image. The owner's charge ends now; the shared bytes stay until the objects are confirmed gone.
  select * into a from public.image_assets where owner = uid and id = it.image_id for update;
  delete from public.clothing_items where id = p_item and owner = uid;
  if a.id is not null then
    update public.image_assets set state = 'pending_delete' where owner = uid and id = a.id;
    update public.usage set stored_bytes = greatest(0, stored_bytes - (a.main_bytes + a.thumb_bytes)) where user_id = uid;
  end if;
  update public.usage set item_count = greatest(0, item_count - 1), revision = revision + 1 where user_id = uid;
  update public.global_capacity set stored_items = greatest(0, stored_items - 1) where singleton;

  res := jsonb_build_object('removedOutfits', to_jsonb(removed), 'changedOutfits', to_jsonb(changed));
  insert into public.purge_ops (owner, op_key, item_id, result) values (uid, p_op, p_item, res);
  return res;
end $$;

revoke all on function private.deletion_impact(uuid, uuid), public.deletion_impact(uuid), public.purge_item(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.deletion_impact(uuid), public.purge_item(uuid, jsonb, uuid) to authenticated;
