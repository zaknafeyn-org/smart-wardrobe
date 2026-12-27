-- Phase 6a: garment attributes, tag and color joins, listing, editing and bulk maintenance.
alter table public.clothing_items
  add column size text check (size is null or char_length(size) between 1 and 40),
  add column brand text check (brand is null or char_length(brand) between 1 and 60),
  add column location_id uuid,
  add column seasons text[] not null default '{}' check (seasons <@ array['spring', 'summer', 'autumn', 'winter']::text[]),
  add column notes text check (notes is null or char_length(notes) <= 2000),
  add column favorite boolean not null default false,
  add column name_sort text generated always as (lower(coalesce(name, ''))) stored;
-- Column-list SET NULL (PG15+) so deleting a location never nulls the owner half of the composite key.
alter table public.clothing_items
  add foreign key (owner, location_id) references public.locations (owner, id) on delete set null (location_id);

create table public.clothing_tags (
  owner uuid not null,
  item_id uuid not null,
  tag_id uuid not null,
  primary key (item_id, tag_id),
  foreign key (owner, item_id) references public.clothing_items (owner, id) on delete cascade,
  foreign key (owner, tag_id) references public.tags (owner, id) on delete cascade
);
create index clothing_tags_tag_idx on public.clothing_tags (owner, tag_id);

create table public.clothing_colors (
  owner uuid not null,
  item_id uuid not null,
  color_id uuid,
  palette_key text check (palette_key in ('black','white','grey','beige','brown','red','orange','yellow','green','blue','navy','purple','pink','multicolor')),
  check ((color_id is null) <> (palette_key is null)), -- exactly one kind
  foreign key (owner, item_id) references public.clothing_items (owner, id) on delete cascade,
  foreign key (owner, color_id) references public.colors (owner, id) on delete cascade
);
create unique index clothing_colors_custom_uq on public.clothing_colors (item_id, color_id) where color_id is not null;
create unique index clothing_colors_palette_uq on public.clothing_colors (item_id, palette_key) where palette_key is not null;
create index clothing_colors_item_idx on public.clothing_colors (owner, item_id);

alter table public.clothing_tags enable row level security;
alter table public.clothing_colors enable row level security;
revoke all on public.clothing_tags, public.clothing_colors from anon, authenticated;
grant select on public.clothing_tags, public.clothing_colors to authenticated;
create policy clothing_tags_own on public.clothing_tags for select to authenticated using (owner = (select auth.uid()) and (select private.is_active_member()));
create policy clothing_colors_own on public.clothing_colors for select to authenticated using (owner = (select auth.uid()) and (select private.is_active_member()));

-- Every write path (edit, bulk, taxonomy reassignment, later image replacement) feeds "newest updated" and revision checks.
create or replace function private.touch_item() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp(); -- not now(): distinct, ordered values even within one transaction
  new.revision := old.revision + 1;
  return new;
end $$;
create trigger clothing_items_touch before update on public.clothing_items for each row execute function private.touch_item();

-- One partial index per sort for the active view (id is the tie-breaker); one for the archive.
create index clothing_items_created_idx on public.clothing_items (owner, created_at desc, id desc) where archived_at is null;
create index clothing_items_updated_idx on public.clothing_items (owner, updated_at desc, id desc) where archived_at is null;
create index clothing_items_name_idx on public.clothing_items (owner, name_sort, id) where archived_at is null;
create index clothing_items_archived_idx on public.clothing_items (owner, created_at desc, id desc) where archived_at is not null;

-- ---------------------------------------------------------------- listing (SECURITY INVOKER: RLS applies)
create or replace function public.list_items(
  p_archived boolean default false, p_search text default null, p_category uuid default null, p_subcategory uuid default null,
  p_seasons text[] default null, p_tag_ids uuid[] default null, p_color_ids uuid[] default null, p_palette text[] default null,
  p_sizes text[] default null, p_location_ids uuid[] default null, p_favorite boolean default null,
  p_sort text default 'created_desc', p_cursor_key text default null, p_cursor_id uuid default null,
  p_limit integer default 25, p_id uuid default null)
returns table (id uuid, name text, category_id uuid, subcategory_id uuid, size text, brand text, location_id uuid, seasons text[], notes text,
  favorite boolean, archived_at timestamptz, created_at timestamptz, updated_at timestamptz, revision integer, thumb_key text, main_key text,
  tag_ids uuid[], color_ids uuid[], palette_keys text[], cursor_key text)
language plpgsql stable set search_path = '' as $$
declare key_expr text; cmp text; dir text; cast_t text; pat text;
begin
  case p_sort
    when 'created_desc' then key_expr := 'i.created_at'; cmp := '<'; dir := 'desc'; cast_t := 'timestamptz';
    when 'updated_desc' then key_expr := 'i.updated_at'; cmp := '<'; dir := 'desc'; cast_t := 'timestamptz';
    when 'name_asc' then key_expr := 'i.name_sort'; cmp := '>'; dir := 'asc'; cast_t := 'text';
    when 'name_desc' then key_expr := 'i.name_sort'; cmp := '<'; dir := 'desc'; cast_t := 'text';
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
      and ($13::uuid is null or (%1$s, i.id) %2$s ($14::%3$s, $13))
    order by %1$s %4$s, i.id %4$s
    limit $15 + 1
  $q$, key_expr, cmp, cast_t, dir)
  using p_id, p_archived, p_category, p_subcategory, p_seasons, p_tag_ids, p_color_ids, p_palette, p_sizes, p_location_ids,
        p_favorite, pat, p_cursor_id, p_cursor_key, greatest(1, least(p_limit, 100));
end $$;

-- ---------------------------------------------------------------- edit
create or replace function private.set_item_joins(uid uuid, item uuid, p_patch jsonb) returns void language plpgsql set search_path = '' as $$
begin
  if p_patch ? 'tag_ids' then
    delete from public.clothing_tags where item_id = item;
    insert into public.clothing_tags (owner, item_id, tag_id)
      select uid, item, x::uuid from jsonb_array_elements_text(coalesce(nullif(p_patch->'tag_ids', 'null'::jsonb), '[]')) x;
  end if;
  if p_patch ? 'color_ids' or p_patch ? 'palette_keys' then
    delete from public.clothing_colors where item_id = item;
    insert into public.clothing_colors (owner, item_id, color_id)
      select uid, item, x::uuid from jsonb_array_elements_text(coalesce(nullif(p_patch->'color_ids', 'null'::jsonb), '[]')) x;
    insert into public.clothing_colors (owner, item_id, palette_key)
      select uid, item, x from jsonb_array_elements_text(coalesce(nullif(p_patch->'palette_keys', 'null'::jsonb), '[]')) x;
  end if;
end $$;

create or replace function public.update_item(p_id uuid, p_expected integer, p_patch jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); cur public.clothing_items%rowtype; txt text;
  cat uuid; sub uuid;
begin
  select * into cur from public.clothing_items where id = p_id and owner = uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if cur.revision <> p_expected then raise exception 'stale' using errcode = 'P0001'; end if;
  cat := case when p_patch ? 'category_id' then (p_patch->>'category_id')::uuid else cur.category_id end;
  sub := case when p_patch ? 'subcategory_id' then (p_patch->>'subcategory_id')::uuid
              when p_patch ? 'category_id' and cat <> cur.category_id then null else cur.subcategory_id end;
  update public.clothing_items set
    name = case when p_patch ? 'name' then nullif(btrim(p_patch->>'name'), '') else name end,
    size = case when p_patch ? 'size' then nullif(btrim(p_patch->>'size'), '') else size end,
    brand = case when p_patch ? 'brand' then nullif(btrim(p_patch->>'brand'), '') else brand end,
    notes = case when p_patch ? 'notes' then nullif(btrim(p_patch->>'notes'), '') else notes end,
    location_id = case when p_patch ? 'location_id' then (p_patch->>'location_id')::uuid else location_id end,
    seasons = case when p_patch ? 'seasons' then coalesce(array(select jsonb_array_elements_text(p_patch->'seasons')), '{}') else seasons end,
    favorite = case when p_patch ? 'favorite' then (p_patch->>'favorite')::boolean else favorite end,
    category_id = cat, subcategory_id = sub
  where id = p_id and owner = uid;
  perform private.set_item_joins(uid, p_id, p_patch);
  return (select revision from public.clothing_items where id = p_id);
end $$;

-- All-or-nothing: every id must be an owned, distinct item or nothing changes.
create or replace function public.bulk_update(p_ids uuid[], p_op jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); ids uuid[]; n integer; cat uuid;
begin
  select array_agg(distinct x) into ids from unnest(p_ids) x;
  if ids is null or cardinality(ids) > 200 then raise exception 'invalid_selection' using errcode = 'P0001'; end if;
  perform 1 from public.clothing_items where owner = uid and id = any(ids) order by id for update;
  select count(*) into n from public.clothing_items where owner = uid and id = any(ids);
  if n <> cardinality(ids) then raise exception 'not_found' using errcode = 'P0001'; end if;

  if p_op ? 'category_id' then
    update public.clothing_items set category_id = (p_op->>'category_id')::uuid, subcategory_id = (p_op->>'subcategory_id')::uuid
      where owner = uid and id = any(ids);
  end if;
  if p_op ? 'archived' then
    update public.clothing_items set archived_at = case when (p_op->>'archived')::boolean then now() else null end
      where owner = uid and id = any(ids);
  end if;
  if p_op ? 'location_id' then update public.clothing_items set location_id = (p_op->>'location_id')::uuid where owner = uid and id = any(ids); end if;
  if p_op ? 'favorite' then update public.clothing_items set favorite = (p_op->>'favorite')::boolean where owner = uid and id = any(ids); end if;
  if p_op ? 'seasons' then
    update public.clothing_items set seasons = coalesce(array(select jsonb_array_elements_text(p_op->'seasons')), '{}') where owner = uid and id = any(ids);
  end if;
  if p_op ? 'add_tag_ids' then
    insert into public.clothing_tags (owner, item_id, tag_id)
      select uid, i, t::uuid from unnest(ids) i cross join jsonb_array_elements_text(p_op->'add_tag_ids') t on conflict do nothing;
    update public.clothing_items set updated_at = updated_at where owner = uid and id = any(ids); -- fires the touch trigger
  end if;
  if p_op ? 'remove_tag_ids' then
    delete from public.clothing_tags where item_id = any(ids) and tag_id in (select x::uuid from jsonb_array_elements_text(p_op->'remove_tag_ids') x);
    update public.clothing_items set updated_at = updated_at where owner = uid and id = any(ids);
  end if;
  return n;
end $$;

revoke all on function public.list_items(boolean, text, uuid, uuid, text[], uuid[], uuid[], text[], text[], uuid[], boolean, text, text, uuid, integer, uuid),
  private.set_item_joins(uuid, uuid, jsonb), public.update_item(uuid, integer, jsonb), public.bulk_update(uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.list_items(boolean, text, uuid, uuid, text[], uuid[], uuid[], text[], text[], uuid[], boolean, text, text, uuid, integer, uuid),
  public.update_item(uuid, integer, jsonb), public.bulk_update(uuid[], jsonb) to authenticated;

-- Evaluate the identity and membership helpers once per statement, not once per row.
drop policy items_own on public.clothing_items;
create policy items_own on public.clothing_items for select to authenticated
  using (owner = (select auth.uid()) and (select private.is_active_member()));
-- list_items also reads image_assets and tags per row. Same treatment (ALTER keeps the command and role).
alter policy image_assets_owner_read on public.image_assets using (owner = (select auth.uid()) and (select private.is_active_member()));
alter policy tags_own on public.tags using (owner = (select auth.uid()) and (select private.is_active_member()));
