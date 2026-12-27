-- Phase 4: owner-bound taxonomy, minimal items, dictionaries, seeding, reorder and reassignment.

-- ---------------------------------------------------------------- tables
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.memberships (user_id) on delete cascade,
  seed_key text check (seed_key ~ '^[a-z_]{2,40}$'),
  label text check (label is null or (label = btrim(label) and char_length(label) between 1 and 60)),
  rank integer not null default 0, -- assigned by trigger on insert
  created_at timestamptz not null default now(),
  check (seed_key is not null or label is not null),
  unique (owner, id)
);
create unique index categories_seed_idx on public.categories (owner, seed_key) where seed_key is not null;
create unique index categories_label_idx on public.categories (owner, lower(regexp_replace(label, '\s+', ' ', 'g'))) where label is not null;
create index categories_order_idx on public.categories (owner, rank, id);

create table public.subcategories (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.memberships (user_id) on delete cascade,
  parent_id uuid not null,
  seed_key text check (seed_key ~ '^[a-z_]{2,40}$'),
  label text check (label is null or (label = btrim(label) and char_length(label) between 1 and 60)),
  rank integer not null default 0, -- assigned by trigger on insert
  created_at timestamptz not null default now(),
  check (seed_key is not null or label is not null),
  unique (owner, id),
  unique (owner, parent_id, id),
  foreign key (owner, parent_id) references public.categories (owner, id)
);
create unique index subcategories_seed_idx on public.subcategories (owner, parent_id, seed_key) where seed_key is not null;
create unique index subcategories_label_idx on public.subcategories (owner, parent_id, lower(regexp_replace(label, '\s+', ' ', 'g'))) where label is not null;
create index subcategories_order_idx on public.subcategories (owner, parent_id, rank, id);

-- Minimal item shape so ownership constraints and moves are real now. Image columns arrive in phase 5.
create table public.clothing_items (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.memberships (user_id) on delete cascade,
  category_id uuid not null,
  subcategory_id uuid,
  name text check (name is null or char_length(name) <= 120),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1,
  unique (owner, id),
  foreign key (owner, category_id) references public.categories (owner, id),
  -- Required parent FK above covers a NULL child; this one rejects a child of another parent.
  foreign key (owner, category_id, subcategory_id) references public.subcategories (owner, parent_id, id)
);
create index clothing_items_owner_cat_idx on public.clothing_items (owner, archived_at, category_id, subcategory_id);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.memberships (user_id) on delete cascade,
  label text not null check (label = btrim(label) and char_length(label) between 1 and 40),
  normalized text generated always as (lower(regexp_replace(label, '\s+', ' ', 'g'))) stored,
  created_at timestamptz not null default now(),
  unique (owner, id),
  unique (owner, normalized)
);
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.memberships (user_id) on delete cascade,
  label text not null check (label = btrim(label) and char_length(label) between 1 and 60),
  normalized text generated always as (lower(regexp_replace(label, '\s+', ' ', 'g'))) stored,
  created_at timestamptz not null default now(),
  unique (owner, id),
  unique (owner, normalized)
);
create table public.colors (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.memberships (user_id) on delete cascade,
  label text not null check (label = btrim(label) and char_length(label) between 1 and 40),
  hex text check (hex is null or hex ~ '^#[0-9A-Fa-f]{6}$'),
  normalized text generated always as (lower(regexp_replace(label, '\s+', ' ', 'g'))) stored,
  created_at timestamptz not null default now(),
  unique (owner, id),
  unique (owner, normalized)
);

alter table public.memberships add column taxonomy_seeded_at timestamptz;

-- ---------------------------------------------------------------- rank assignment on insert
create or replace function private.assign_rank() returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.owner::text || ':taxonomy', 0));
  if tg_table_name = 'categories' then
    select coalesce(max(rank) + 1, 0) into new.rank from public.categories where owner = new.owner;
  else
    select coalesce(max(rank) + 1, 0) into new.rank from public.subcategories where owner = new.owner and parent_id = new.parent_id;
  end if;
  return new;
end $$;
create trigger categories_rank before insert on public.categories for each row execute function private.assign_rank();
create trigger subcategories_rank before insert on public.subcategories for each row execute function private.assign_rank();

-- ---------------------------------------------------------------- seeding (once per owner)
create or replace function private.seed_taxonomy(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  spec constant jsonb := '[
    ["tops",["t_shirts","shirts","blouses","sweaters","hoodies"]],
    ["bottoms",["jeans","trousers","shorts","skirts","leggings"]],
    ["dresses_jumpsuits",["dresses","jumpsuits","overalls"]],
    ["outerwear",["jackets","coats","raincoats","vests"]],
    ["shoes",["sneakers","boots","sandals","heels","loafers"]],
    ["bags",["handbags","backpacks","clutches"]],
    ["accessories",["hats","scarves","belts","gloves","sunglasses"]],
    ["swimwear",["swimsuits","bikinis","swim_shorts"]],
    ["underwear",["bras","briefs","socks","tights"]],
    ["jewelry",["earrings","rings","necklaces","bracelets"]]
  ]';
  p jsonb; c text; cat_id uuid; pr int := 0; cr int;
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':taxonomy', 0));
  if exists (select 1 from public.memberships where user_id = uid and taxonomy_seeded_at is not null) then return; end if;
  for p in select * from jsonb_array_elements(spec) loop
    insert into public.categories (owner, seed_key, rank) values (uid, p->>0, pr) returning id into cat_id;
    pr := pr + 1; cr := 0;
    for c in select jsonb_array_elements_text(p->1) loop
      insert into public.subcategories (owner, parent_id, seed_key, rank) values (uid, cat_id, c, cr);
      cr := cr + 1;
    end loop;
  end loop;
  update public.memberships set taxonomy_seeded_at = now() where user_id = uid;
end $$;
revoke all on function private.seed_taxonomy(uuid) from public, anon, authenticated;

create or replace function private.seed_on_membership() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.seed_taxonomy(new.user_id);
  return new;
end $$;
create trigger memberships_seed after insert on public.memberships for each row execute function private.seed_on_membership();

-- Backfill members activated before this migration (they have no categories yet).
do $$ declare m record; begin
  for m in select user_id from public.memberships where taxonomy_seeded_at is null loop
    perform private.seed_taxonomy(m.user_id);
  end loop;
end $$;

-- ---------------------------------------------------------------- helpers
create or replace function private.renumber(uid uuid, parent uuid) returns void language plpgsql set search_path = '' as $$
begin
  if parent is null then
    update public.categories c set rank = r.n from (
      select id, (row_number() over (order by rank, id) - 1)::int n from public.categories where owner = uid) r
    where c.id = r.id and c.rank <> r.n;
  else
    update public.subcategories s set rank = r.n from (
      select id, (row_number() over (order by rank, id) - 1)::int n from public.subcategories where owner = uid and parent_id = parent) r
    where s.id = r.id and s.rank <> r.n;
  end if;
end $$;

create or replace function private.require_member() returns uuid language plpgsql stable set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not private.is_active_member(uid) then raise exception 'forbidden' using errcode = '42501'; end if;
  return uid;
end $$;

-- ---------------------------------------------------------------- reorder
create or replace function public.reorder_categories(ordered_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member();
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':taxonomy', 0));
  if (select array_agg(id order by id) from public.categories where owner = uid) is distinct from (select array_agg(x order by x) from unnest(ordered_ids) x) then
    raise exception 'stale_order' using errcode = 'P0001';
  end if;
  update public.categories c set rank = o.n - 1 from unnest(ordered_ids) with ordinality o(id, n) where c.id = o.id and c.owner = uid;
end $$;

create or replace function public.reorder_subcategories(parent uuid, ordered_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member();
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':taxonomy', 0));
  if not exists (select 1 from public.categories where id = parent and owner = uid) then raise exception 'not_found' using errcode = 'P0001'; end if;
  if (select array_agg(id order by id) from public.subcategories where owner = uid and parent_id = parent) is distinct from (select array_agg(x order by x) from unnest(ordered_ids) x) then
    raise exception 'stale_order' using errcode = 'P0001';
  end if;
  update public.subcategories s set rank = o.n - 1 from unnest(ordered_ids) with ordinality o(id, n) where s.id = o.id and s.owner = uid;
end $$;

-- ---------------------------------------------------------------- removal with reassignment
create or replace function public.delete_category(category uuid, dest_category uuid default null, dest_subcategory uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':taxonomy', 0));
  if not exists (select 1 from public.categories where id = category and owner = uid) then raise exception 'not_found' using errcode = 'P0001'; end if;
  select count(*) into n from public.clothing_items where owner = uid and category_id = category; -- active and archived
  if n > 0 then
    if dest_category is null then raise exception 'destination_required' using errcode = 'P0001'; end if;
    if dest_category = category or not exists (select 1 from public.categories where id = dest_category and owner = uid)
       or (dest_subcategory is not null and not exists (select 1 from public.subcategories where id = dest_subcategory and owner = uid and parent_id = dest_category)) then
      raise exception 'invalid_destination' using errcode = 'P0001';
    end if;
    update public.clothing_items set category_id = dest_category, subcategory_id = dest_subcategory, updated_at = now(), revision = revision + 1
      where owner = uid and category_id = category;
  end if;
  delete from public.subcategories where owner = uid and parent_id = category;
  delete from public.categories where id = category and owner = uid;
  perform private.renumber(uid, null);
  return n;
end $$;

create or replace function public.delete_subcategory(subcategory uuid, dest_category uuid default null, dest_subcategory uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); n integer; par uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':taxonomy', 0));
  select parent_id into par from public.subcategories where id = subcategory and owner = uid;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  select count(*) into n from public.clothing_items where owner = uid and subcategory_id = subcategory;
  if n > 0 then
    if dest_category is null then raise exception 'destination_required' using errcode = 'P0001'; end if;
    if not exists (select 1 from public.categories where id = dest_category and owner = uid)
       or dest_subcategory = subcategory
       or (dest_subcategory is not null and not exists (select 1 from public.subcategories where id = dest_subcategory and owner = uid and parent_id = dest_category)) then
      raise exception 'invalid_destination' using errcode = 'P0001';
    end if;
    update public.clothing_items set category_id = dest_category, subcategory_id = dest_subcategory, updated_at = now(), revision = revision + 1
      where owner = uid and subcategory_id = subcategory;
  end if;
  delete from public.subcategories where id = subcategory and owner = uid;
  perform private.renumber(uid, par);
  return n;
end $$;

create or replace function public.taxonomy_item_counts() returns table (category_id uuid, subcategory_id uuid, item_count bigint)
language sql stable security invoker set search_path = '' as $$
  select i.category_id, i.subcategory_id, count(*) from public.clothing_items i group by 1, 2
$$;

revoke all on function public.reorder_categories(uuid[]), public.reorder_subcategories(uuid, uuid[]),
  public.delete_category(uuid, uuid, uuid), public.delete_subcategory(uuid, uuid, uuid), public.taxonomy_item_counts() from public, anon;
grant execute on function public.reorder_categories(uuid[]), public.reorder_subcategories(uuid, uuid[]),
  public.delete_category(uuid, uuid, uuid), public.delete_subcategory(uuid, uuid, uuid), public.taxonomy_item_counts() to authenticated;

-- ---------------------------------------------------------------- RLS and grants
alter table public.categories enable row level security;
alter table public.subcategories enable row level security;
alter table public.clothing_items enable row level security;
alter table public.tags enable row level security;
alter table public.locations enable row level security;
alter table public.colors enable row level security;
revoke all on public.categories, public.subcategories, public.clothing_items, public.tags, public.locations, public.colors from anon, authenticated;

-- Taxonomy: read own; insert new custom rows (rank by trigger); rename label only; removal only via functions.
grant select on public.categories, public.subcategories, public.clothing_items to authenticated;
grant insert (owner, label) on public.categories to authenticated;
grant insert (owner, parent_id, label) on public.subcategories to authenticated;
grant update (label) on public.categories, public.subcategories to authenticated;
create policy categories_own on public.categories for select to authenticated using (owner = auth.uid() and private.is_active_member());
create policy categories_insert on public.categories for insert to authenticated with check (owner = auth.uid() and private.is_active_member());
create policy categories_rename on public.categories for update to authenticated using (owner = auth.uid() and private.is_active_member()) with check (owner = auth.uid());
create policy subcategories_own on public.subcategories for select to authenticated using (owner = auth.uid() and private.is_active_member());
create policy subcategories_insert on public.subcategories for insert to authenticated with check (owner = auth.uid() and private.is_active_member());
create policy subcategories_rename on public.subcategories for update to authenticated using (owner = auth.uid() and private.is_active_member()) with check (owner = auth.uid());
-- Items are read-only to clients until phase 5/6 adds validated write paths.
create policy items_own on public.clothing_items for select to authenticated using (owner = auth.uid() and private.is_active_member());

-- Dictionaries: plain owner CRUD under RLS (join-table cascades arrive with phase 6).
grant select, delete on public.tags, public.locations, public.colors to authenticated;
grant insert (owner, label) on public.tags, public.locations to authenticated;
grant insert (owner, label, hex) on public.colors to authenticated;
grant update (label) on public.tags, public.locations to authenticated;
grant update (label, hex) on public.colors to authenticated;
do $$ declare t text; begin
  foreach t in array array['tags', 'locations', 'colors'] loop
    execute format('create policy %1$s_own on public.%1$s for select to authenticated using (owner = auth.uid() and private.is_active_member())', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check (owner = auth.uid() and private.is_active_member())', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using (owner = auth.uid() and private.is_active_member()) with check (owner = auth.uid())', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated using (owner = auth.uid() and private.is_active_member())', t);
  end loop;
end $$;
