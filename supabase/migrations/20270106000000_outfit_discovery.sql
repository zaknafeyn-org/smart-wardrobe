-- Outfit discovery (Phase 8c): duplicate an outfit, find outfits by garment, and count garment usage.

alter table public.outfit_ops add column omitted integer not null default 0;

-- ---------------------------------------------------------------- duplicate
-- The copy is a new private draft. It starts from the published version (what the member sees in the grid), else the draft.
-- Archived garments are left out and counted; a copy with nothing left is refused. `p_new` is chosen by the client, so a
-- retried request cannot create two copies.
create or replace function public.duplicate_outfit(p_source uuid, p_new uuid, p_op uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); prior record; sv public.outfit_versions%rowtype; total integer; kept integer; lim integer; ver uuid;
begin
  -- Lock first, then look for the operation: a retry that overlaps the first request waits for it and replays its answer.
  perform 1 from public.usage where user_id = uid for update;
  select * into prior from public.outfit_ops where owner = uid and op_key = p_op;
  if found then
    if prior.outfit <> p_new then raise exception 'operation_conflict' using errcode = 'P0001'; end if;
    return jsonb_build_object('revision', prior.revision, 'omitted', prior.omitted);
  end if;
  select * into sv from public.outfit_versions where owner = uid and outfit = p_source order by (kind = 'published') desc limit 1;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  select count(*) into total from public.outfit_items where version = sv.id;
  select count(*) into kept from public.outfit_items i join public.clothing_items c on c.owner = i.owner and c.id = i.clothing_id
    where i.version = sv.id and c.archived_at is null;
  if kept = 0 then raise exception 'no_active_garments' using errcode = 'P0001'; end if;
  if exists (select 1 from public.outfits where id = p_new) then raise exception 'operation_conflict' using errcode = 'P0001'; end if;
  select max_outfits into lim from public.user_quotas where user_id = uid;
  if (select count(*) from public.outfits where owner = uid) >= lim then raise exception 'outfit_limit' using errcode = 'P0001'; end if;

  insert into public.outfits (id, owner) values (p_new, uid);
  insert into public.outfit_versions (owner, outfit, kind, ratio, background, title, description, mood, occasion, seasons, favorite)
    values (uid, p_new, 'draft', sv.ratio, sv.background, sv.title, sv.description, sv.mood, sv.occasion, sv.seasons, sv.favorite)
    returning id into ver;
  insert into public.outfit_items (owner, version, clothing_id, center_x, center_y, width, height, rotation, flip_x, z)
    select uid, ver, i.clothing_id, i.center_x, i.center_y, i.width, i.height, i.rotation, i.flip_x, (row_number() over (order by i.z) - 1)::integer
    from public.outfit_items i join public.clothing_items c on c.owner = i.owner and c.id = i.clothing_id
    where i.version = sv.id and c.archived_at is null;
  insert into public.outfit_tags (owner, version, tag_id) select uid, ver, t.tag_id from public.outfit_tags t where t.version = sv.id;
  insert into public.outfit_ops (owner, op_key, outfit, revision, omitted) values (uid, p_op, p_new, 1, total - kept);
  return jsonb_build_object('revision', 1, 'omitted', total - kept);
end $$;

-- ---------------------------------------------------------------- find by garment
-- Outfits that contain any of the given garments, or every one of them with p_match = 'all'. 'published' looks at last publications only,
-- so a draft never shows a garment as used; 'drafts' is the private side.
drop function public.list_outfits(text, boolean, text, uuid, integer);
create function public.list_outfits(
  p_view text default 'published', p_favorite boolean default null, p_cursor_key text default null, p_cursor_id uuid default null, p_limit integer default 25,
  p_garments uuid[] default null, p_match text default 'any')
returns table (id uuid, revision integer, title text, favorite boolean, ratio text, background text, preview_thumb_key text, preview_stale boolean,
  layer_count integer, has_draft boolean, has_published boolean, updated_at timestamptz, cursor_key text)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_member();
begin
  if p_view not in ('published', 'drafts') or cardinality(p_garments) > 10 or p_match not in ('any', 'all') then raise exception 'invalid_selection' using errcode = 'P0001'; end if;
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
      and (p_garments is null
           or (p_match = 'any' and exists (select 1 from public.outfit_items i where i.version = v.id and i.owner = uid and i.clothing_id = any (p_garments)))
           or (p_match = 'all' and not exists (select 1 from unnest(p_garments) g
                 where not exists (select 1 from public.outfit_items i where i.version = v.id and i.owner = uid and i.clothing_id = g))))
      and (p_cursor_id is null or (v.updated_at, o.id) < (p_cursor_key::timestamptz, p_cursor_id))
    order by v.updated_at desc, o.id desc
    limit greatest(1, least(p_limit, 100)) + 1;
end $$;

-- ---------------------------------------------------------------- garment usage
drop function public.list_items(boolean, text, uuid, uuid, text[], uuid[], uuid[], text[], text[], uuid[], boolean, text, text, uuid, integer, uuid);
create or replace function public.list_items(
  p_archived boolean default false, p_search text default null, p_category uuid default null, p_subcategory uuid default null,
  p_seasons text[] default null, p_tag_ids uuid[] default null, p_color_ids uuid[] default null, p_palette text[] default null,
  p_sizes text[] default null, p_location_ids uuid[] default null, p_favorite boolean default null,
  p_sort text default 'created_desc', p_cursor_key text default null, p_cursor_id uuid default null,
  p_limit integer default 25, p_id uuid default null, p_usage text default null)
returns table (id uuid, name text, category_id uuid, subcategory_id uuid, size text, brand text, location_id uuid, seasons text[], notes text,
  favorite boolean, archived_at timestamptz, created_at timestamptz, updated_at timestamptz, revision integer, thumb_key text, main_key text,
  tag_ids uuid[], color_ids uuid[], palette_keys text[], cursor_key text)
language plpgsql stable set search_path = '' as $$
declare key_expr text; cmp text; dir text; cast_t text; pat text;
  used_expr constant text := '(select count(distinct v.outfit) from public.outfit_items oi join public.outfit_versions v on v.id = oi.version where oi.clothing_id = i.id and v.kind = ''published'')';
begin
  if p_usage not in ('used', 'unused') then p_usage := null; end if;
  case p_sort
    when 'created_desc' then key_expr := 'i.created_at'; cmp := '<'; dir := 'desc'; cast_t := 'timestamptz';
    when 'updated_desc' then key_expr := 'i.updated_at'; cmp := '<'; dir := 'desc'; cast_t := 'timestamptz';
    when 'name_asc' then key_expr := 'i.name_sort'; cmp := '>'; dir := 'asc'; cast_t := 'text';
    when 'name_desc' then key_expr := 'i.name_sort'; cmp := '<'; dir := 'desc'; cast_t := 'text';
    -- Usage counts published outfits only: a draft is private work in progress and says nothing about the garment being worn.
    when 'used_desc' then key_expr := used_expr; cmp := '<'; dir := 'desc'; cast_t := 'bigint';
    when 'used_asc' then key_expr := used_expr; cmp := '>'; dir := 'asc'; cast_t := 'bigint';
    else raise exception 'invalid_sort' using errcode = 'P0001';
  end case;
  if p_search is not null and btrim(p_search) <> '' then
    pat := '%' || replace(replace(replace(btrim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  return query execute format($q$
    select i.id, i.name, i.category_id, i.subcategory_id, i.size, i.brand, i.location_id, i.seasons, i.notes, i.favorite,
      i.archived_at, i.created_at, i.updated_at, i.revision, a.thumb_key, a.main_key,
      coalesce((select array_agg(t.tag_id order by t.tag_id) from public.clothing_tags t where t.item_id = i.id), '{}'),
      coalesce((select array_agg(c.color_id order by c.color_id) from public.clothing_colors c where c.item_id = i.id and c.color_id is not null), '{}'),
      coalesce((select array_agg(c.palette_key order by c.palette_key) from public.clothing_colors c where c.item_id = i.id and c.palette_key is not null), '{}'),
      %1$s::text
    from public.clothing_items i
    left join public.image_assets a on a.owner = i.owner and a.id = i.image_id
    where ($1::uuid is null or i.id = $1)
      and ($2::boolean is null or (i.archived_at is not null) = $2)
      and ($3::uuid is null or i.category_id = $3)
      and ($4::uuid is null or i.subcategory_id = $4)
      and ($5::text[] is null or i.seasons && $5)
      and ($6::uuid[] is null or exists (select 1 from public.clothing_tags t where t.item_id = i.id and t.tag_id = any($6)))
      and (($7::uuid[] is null and $8::text[] is null)
           or exists (select 1 from public.clothing_colors c where c.item_id = i.id and (c.color_id = any($7) or c.palette_key = any($8))))
      and ($9::text[] is null or lower(i.size) = any($9))
      and ($10::uuid[] is null or i.location_id = any($10))
      and ($11::boolean is null or i.favorite = $11)
      and ($12::text is null or i.name ilike $12 escape '\' or i.brand ilike $12 escape '\' or i.notes ilike $12 escape '\'
           or exists (select 1 from public.clothing_tags t join public.tags g on g.owner = t.owner and g.id = t.tag_id
                      where t.item_id = i.id and g.label ilike $12 escape '\'))
      and ($16::text is null or ($16 = 'used') = exists (select 1 from public.outfit_items oi join public.outfit_versions v on v.id = oi.version
                                                       where oi.clothing_id = i.id and v.kind = 'published'))
      and ($13::uuid is null or (%1$s, i.id) %2$s ($14::%3$s, $13))
    order by %1$s %4$s, i.id %4$s
    limit $15 + 1
  $q$, key_expr, cmp, cast_t, dir)
  using p_id, p_archived, p_category, p_subcategory, p_seasons, p_tag_ids, p_color_ids, p_palette, p_sizes, p_location_ids,
        p_favorite, pat, p_cursor_id, p_cursor_key, greatest(1, least(p_limit, 100)), p_usage;
end $$;

revoke all on function public.duplicate_outfit(uuid, uuid, uuid), public.list_outfits(text, boolean, text, uuid, integer, uuid[], text),
  public.list_items(boolean, text, uuid, uuid, text[], uuid[], uuid[], text[], text[], uuid[], boolean, text, text, uuid, integer, uuid, text) from public, anon, authenticated;
grant execute on function public.duplicate_outfit(uuid, uuid, uuid), public.list_outfits(text, boolean, text, uuid, integer, uuid[], text),
  public.list_items(boolean, text, uuid, uuid, text[], uuid[], uuid[], text[], text[], uuid[], boolean, text, text, uuid, integer, uuid, text) to authenticated;
