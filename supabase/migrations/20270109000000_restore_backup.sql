-- Phase 10c: additive, resumable restore of a v1 backup into the signed-in owner.
-- A job is scoped to one owner and one backup (SHA-256 of backup.json). Its map records, for every backup-local id, the id it
-- became in this account and whether the job created it. Every step is idempotent: replaying it returns what the first run did.
-- Nothing here ever updates or deletes a record the job did not create, and nothing reads or writes another owner's rows.

create table public.restore_jobs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.memberships (user_id) on delete cascade,
  backup_hash text not null check (backup_hash ~ '^[0-9a-f]{64}$'),
  state text not null default 'open' check (state in ('open', 'done', 'rolled_back')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, id)
);
-- One open job per backup: starting the same restore again resumes it instead of duplicating it.
create unique index restore_jobs_open_idx on public.restore_jobs (owner, backup_hash) where state = 'open';

create table public.restore_map (
  job uuid not null,
  owner uuid not null,
  kind text not null check (kind in ('category', 'subcategory', 'tag', 'location', 'color', 'garment', 'outfit')),
  local_id text not null check (char_length(local_id) between 1 and 64),
  new_id uuid not null,
  created boolean not null, -- false: the entry was mapped to something the account already had
  primary key (job, kind, local_id),
  foreign key (owner, job) references public.restore_jobs (owner, id) on delete cascade
);
create index restore_map_new_idx on public.restore_map (owner, kind, new_id);

alter table public.restore_jobs enable row level security;
alter table public.restore_map enable row level security;
revoke all on public.restore_jobs, public.restore_map from anon, authenticated;
grant select on public.restore_jobs, public.restore_map to authenticated;
create policy restore_jobs_own on public.restore_jobs for select to authenticated using (owner = (select auth.uid()) and (select private.is_active_member()));
create policy restore_map_own on public.restore_map for select to authenticated using (owner = (select auth.uid()) and (select private.is_active_member()));

-- The caller's open job, or an error: another member's job id is indistinguishable from a missing one.
create or replace function private.restore_job(uid uuid, p_job uuid) returns public.restore_jobs language plpgsql set search_path = '' as $$
declare j public.restore_jobs%rowtype;
begin
  select * into j from public.restore_jobs where id = p_job and owner = uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if j.state <> 'open' then raise exception 'conflict' using errcode = 'P0001'; end if;
  return j;
end $$;

create or replace function private.restore_id(p_job uuid, p_kind text, p_local text) returns uuid language plpgsql stable set search_path = '' as $$
declare r uuid;
begin
  select new_id into r from public.restore_map where job = p_job and kind = p_kind and local_id = p_local;
  if r is null then raise exception 'invalid_reference' using errcode = 'P0001'; end if;
  return r;
end $$;

-- Starts the restore of this backup, or returns the open one with everything it has done so far.
create or replace function public.restore_begin(p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); j public.restore_jobs%rowtype;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid_selection' using errcode = 'P0001'; end if;
  perform 1 from public.usage where user_id = uid for update;
  select * into j from public.restore_jobs where owner = uid and backup_hash = p_hash and state = 'open';
  if not found then insert into public.restore_jobs (owner, backup_hash) values (uid, p_hash) returning * into j; end if;
  return jsonb_build_object('job', j.id, 'createdAt', j.created_at,
    'map', coalesce((select jsonb_agg(jsonb_build_object('kind', m.kind, 'local', m.local_id, 'id', m.new_id, 'created', m.created)
                                      order by m.kind, m.local_id) from public.restore_map m where m.job = j.id), '[]'::jsonb));
end $$;

-- Dictionaries: each entry is either mapped to an existing entry the member chose or created. Entries already in the map are skipped.
create or replace function public.restore_dictionaries(p_job uuid, p_doc jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); j public.restore_jobs%rowtype; r record; nid uuid; par uuid;
begin
  j := private.restore_job(uid, p_job);
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':taxonomy', 0));

  for r in select * from jsonb_to_recordset(coalesce(p_doc->'categories', '[]')) as x("local" text, label text, "mapTo" uuid) loop
    continue when exists (select 1 from public.restore_map where job = p_job and kind = 'category' and local_id = r."local");
    if r."mapTo" is not null then
      if not exists (select 1 from public.categories where id = r."mapTo" and owner = uid) then raise exception 'invalid_reference' using errcode = 'P0001'; end if;
      insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'category', r."local", r."mapTo", false);
    else
      insert into public.categories (owner, label) values (uid, btrim(r.label)) returning id into nid;
      insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'category', r."local", nid, true);
    end if;
  end loop;

  for r in select * from jsonb_to_recordset(coalesce(p_doc->'subcategories', '[]')) as x("local" text, parent text, label text, "mapTo" uuid) loop
    continue when exists (select 1 from public.restore_map where job = p_job and kind = 'subcategory' and local_id = r."local");
    par := private.restore_id(p_job, 'category', r.parent);
    if r."mapTo" is not null then
      if not exists (select 1 from public.subcategories where id = r."mapTo" and owner = uid and parent_id = par) then raise exception 'invalid_reference' using errcode = 'P0001'; end if;
      insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'subcategory', r."local", r."mapTo", false);
    else
      insert into public.subcategories (owner, parent_id, label) values (uid, par, btrim(r.label)) returning id into nid;
      insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'subcategory', r."local", nid, true);
    end if;
  end loop;

  for r in select * from jsonb_to_recordset(coalesce(p_doc->'tags', '[]')) as x("local" text, label text, "mapTo" uuid) loop
    continue when exists (select 1 from public.restore_map where job = p_job and kind = 'tag' and local_id = r."local");
    if r."mapTo" is not null then
      if not exists (select 1 from public.tags where id = r."mapTo" and owner = uid) then raise exception 'invalid_reference' using errcode = 'P0001'; end if;
      insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'tag', r."local", r."mapTo", false);
    else
      insert into public.tags (owner, label) values (uid, btrim(r.label)) returning id into nid;
      insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'tag', r."local", nid, true);
    end if;
  end loop;

  for r in select * from jsonb_to_recordset(coalesce(p_doc->'locations', '[]')) as x("local" text, label text, "mapTo" uuid) loop
    continue when exists (select 1 from public.restore_map where job = p_job and kind = 'location' and local_id = r."local");
    if r."mapTo" is not null then
      if not exists (select 1 from public.locations where id = r."mapTo" and owner = uid) then raise exception 'invalid_reference' using errcode = 'P0001'; end if;
      insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'location', r."local", r."mapTo", false);
    else
      insert into public.locations (owner, label) values (uid, btrim(r.label)) returning id into nid;
      insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'location', r."local", nid, true);
    end if;
  end loop;

  for r in select * from jsonb_to_recordset(coalesce(p_doc->'colors', '[]')) as x("local" text, label text, hex text, "mapTo" uuid) loop
    continue when exists (select 1 from public.restore_map where job = p_job and kind = 'color' and local_id = r."local");
    if r."mapTo" is not null then
      if not exists (select 1 from public.colors where id = r."mapTo" and owner = uid) then raise exception 'invalid_reference' using errcode = 'P0001'; end if;
      insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'color', r."local", r."mapTo", false);
    else
      insert into public.colors (owner, label, hex) values (uid, btrim(r.label), r.hex) returning id into nid;
      insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'color', r."local", nid, true);
    end if;
  end loop;
  update public.restore_jobs set updated_at = now() where id = p_job;
exception
  when unique_violation then raise exception 'duplicate_name' using errcode = 'P0001';
  when check_violation or invalid_text_representation then raise exception 'invalid_name' using errcode = 'P0001';
end $$;

-- The image was uploaded through the normal upload function, which created the item with its image and charged the quota.
-- Here its attributes are set and it is recorded as this backup's garment. Only an item created after the job began qualifies,
-- so no existing garment can be adopted and overwritten.
create or replace function public.restore_garment(p_job uuid, p_local text, p_item uuid, p_doc jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); j public.restore_jobs%rowtype; prior uuid; it public.clothing_items%rowtype; patch jsonb;
  cat uuid; sub uuid; loc uuid; tags jsonb; cols jsonb;
begin
  j := private.restore_job(uid, p_job);
  select new_id into prior from public.restore_map where job = p_job and kind = 'garment' and local_id = p_local;
  if found then
    if prior <> p_item then raise exception 'operation_conflict' using errcode = 'P0001'; end if;
    return prior;
  end if;
  select * into it from public.clothing_items where id = p_item and owner = uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if it.created_at < j.created_at or exists (select 1 from public.restore_map where owner = uid and kind = 'garment' and new_id = p_item) then
    raise exception 'conflict' using errcode = 'P0001';
  end if;
  cat := private.restore_id(p_job, 'category', p_doc->>'categoryId');
  sub := case when p_doc->>'subcategoryId' is null then null else private.restore_id(p_job, 'subcategory', p_doc->>'subcategoryId') end;
  loc := case when p_doc->>'locationId' is null then null else private.restore_id(p_job, 'location', p_doc->>'locationId') end;
  select coalesce(jsonb_agg(private.restore_id(p_job, 'tag', t)), '[]') into tags from jsonb_array_elements_text(coalesce(p_doc->'tagIds', '[]')) t;
  select coalesce(jsonb_agg(private.restore_id(p_job, 'color', c)), '[]') into cols from jsonb_array_elements_text(coalesce(p_doc->'colorIds', '[]')) c;
  patch := jsonb_build_object('name', p_doc->'name', 'category_id', cat, 'subcategory_id', sub, 'size', p_doc->'size', 'brand', p_doc->'brand',
    'notes', p_doc->'notes', 'location_id', loc, 'seasons', coalesce(p_doc->'seasons', '[]'), 'favorite', coalesce(p_doc->'favorite', 'false'),
    'tag_ids', tags, 'color_ids', cols, 'palette_keys', coalesce(p_doc->'palette', '[]'));
  perform public.update_item(p_item, it.revision, patch);
  if coalesce((p_doc->>'archived')::boolean, false) then perform public.bulk_update(array[p_item], '{"archived": true}'); end if;
  insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'garment', p_local, p_item, true);
  update public.restore_jobs set updated_at = now() where id = p_job;
  return p_item;
exception
  when check_violation or invalid_text_representation then raise exception 'invalid_selection' using errcode = 'P0001';
end $$;

-- One outfit with its published and draft version. Garments and tags are named by backup-local id and must be in this job's map,
-- which is what makes an archived garment an acceptable reference here: it is a verified relationship restored by this job.
-- A published version has no preview yet; it reads as outdated, and the owner's browser draws it (phase 9).
create or replace function public.restore_outfit(p_job uuid, p_local text, p_doc jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); j public.restore_jobs%rowtype; prior uuid; oid uuid; lim integer; vk text; v jsonb; comp jsonb; meta jsonb;
  ver uuid; n integer; tag_ids uuid[]; published boolean := false;
begin
  j := private.restore_job(uid, p_job);
  perform 1 from public.usage where user_id = uid for update;
  select new_id into prior from public.restore_map where job = p_job and kind = 'outfit' and local_id = p_local;
  if found then return prior; end if;
  if (p_doc->'published') is null or (p_doc->'published') = 'null'::jsonb then
    if (p_doc->'draft') is null or (p_doc->'draft') = 'null'::jsonb then raise exception 'invalid_composition' using errcode = 'P0001'; end if;
  end if;
  select max_outfits into lim from public.user_quotas where user_id = uid;
  if (select count(*) from public.outfits where owner = uid) >= lim then raise exception 'outfit_limit' using errcode = 'P0001'; end if;
  insert into public.outfits (id, owner) values (gen_random_uuid(), uid) returning id into oid;

  foreach vk in array array['draft', 'published'] loop
    v := p_doc->vk;
    continue when v is null or v = 'null'::jsonb;
    comp := v->'composition'; meta := v->'meta';
    if comp is null or jsonb_typeof(comp->'items') <> 'array' then raise exception 'invalid_composition' using errcode = 'P0001'; end if;
    n := jsonb_array_length(comp->'items');
    if n < 1 or n > 30 or comp->>'aspectRatio' not in ('4:5', '1:1', '5:4') then raise exception 'invalid_composition' using errcode = 'P0001'; end if;
    if (select count(distinct x->>'clothingId') from jsonb_array_elements(comp->'items') x) <> n
       or (select count(distinct (x->>'zIndex')::integer) from jsonb_array_elements(comp->'items') x) <> n
       or (select min((x->>'zIndex')::integer) from jsonb_array_elements(comp->'items') x) <> 0
       or (select max((x->>'zIndex')::integer) from jsonb_array_elements(comp->'items') x) <> n - 1
    then raise exception 'invalid_composition' using errcode = 'P0001'; end if;
    select coalesce(array_agg(private.restore_id(p_job, 'tag', t)), '{}') into tag_ids from jsonb_array_elements_text(coalesce(meta->'tagIds', '[]')) t;
    insert into public.outfit_versions (owner, outfit, kind, ratio, background, title, description, mood, occasion, seasons, favorite, published_at)
      values (uid, oid, vk, comp->>'aspectRatio', nullif(comp->>'background', ''), nullif(btrim(meta->>'title'), ''), nullif(btrim(meta->>'description'), ''),
        nullif(btrim(meta->>'mood'), ''), nullif(btrim(meta->>'occasion'), ''),
        coalesce(array(select jsonb_array_elements_text(coalesce(meta->'seasons', '[]'::jsonb))), '{}'), coalesce((meta->>'favorite')::boolean, false),
        case when vk = 'published' then coalesce((v->>'publishedAt')::timestamptz, now()) end)
      returning id into ver;
    insert into public.outfit_items (owner, version, clothing_id, center_x, center_y, width, height, rotation, flip_x, z)
      select uid, ver, private.restore_id(p_job, 'garment', x->>'clothingId'), (x->>'centerX')::double precision, (x->>'centerY')::double precision,
        (x->>'width')::double precision, (x->>'height')::double precision, (x->>'rotation')::double precision, coalesce((x->>'flipX')::boolean, false), (x->>'zIndex')::integer
      from jsonb_array_elements(comp->'items') x;
    insert into public.outfit_tags (owner, version, tag_id) select uid, ver, t from unnest(tag_ids) t;
    if vk = 'published' then published := true; end if;
  end loop;
  if published then update public.usage set outfit_count = outfit_count + 1 where user_id = uid; end if;
  insert into public.restore_map (job, owner, kind, local_id, new_id, created) values (p_job, uid, 'outfit', p_local, oid, true);
  update public.restore_jobs set updated_at = now() where id = p_job;
  return oid;
exception
  when check_violation or invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or null_value_not_allowed or unique_violation then
    raise exception 'invalid_composition' using errcode = 'P0001';
end $$;

-- Preferences replace the current ones only when the member asked for it (the caller decides); the table's own checks apply.
create or replace function public.restore_settings(p_job uuid, p_doc jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); j public.restore_jobs%rowtype;
begin
  j := private.restore_job(uid, p_job);
  update public.user_settings set
    locale = coalesce(p_doc->>'locale', locale), theme = coalesce(p_doc->>'theme', theme), borders = coalesce((p_doc->>'borders')::boolean, borders),
    card_mode = coalesce(p_doc->>'cardMode', card_mode), columns_phone = coalesce((p_doc->>'columnsPhone')::integer, columns_phone),
    columns_tablet = coalesce((p_doc->>'columnsTablet')::integer, columns_tablet), columns_desktop = coalesce((p_doc->>'columnsDesktop')::integer, columns_desktop),
    batch_size = coalesce((p_doc->>'batchSize')::integer, batch_size), updated_at = now()
  where user_id = uid;
exception
  when check_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'invalid_selection' using errcode = 'P0001';
end $$;

create or replace function public.restore_finish(p_job uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); j public.restore_jobs%rowtype;
begin
  j := private.restore_job(uid, p_job);
  update public.restore_jobs set state = 'done', updated_at = now() where id = p_job;
end $$;

-- Removes what this job created, and only that, after the member confirmed it. An outfit the job created goes; a garment it created
-- goes unless something that is not the job's still uses it; a dictionary entry it created goes unless something still uses it.
-- Whatever is kept is counted so the member is told.
create or replace function public.restore_rollback(p_job uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_member(); j public.restore_jobs%rowtype; m record; pv uuid; asset uuid; impact jsonb;
  outfits_n integer := 0; garments_n integer := 0; kept_garments integer := 0; dict_n integer := 0; kept_dict integer := 0;
begin
  perform 1 from public.global_capacity where singleton for update;
  perform 1 from public.usage where user_id = uid for update;
  select * into j from public.restore_jobs where id = p_job and owner = uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if j.state = 'rolled_back' then raise exception 'conflict' using errcode = 'P0001'; end if;

  for m in select * from public.restore_map where job = p_job and kind = 'outfit' and created order by new_id loop
    select id, preview_asset into pv, asset from public.outfit_versions where outfit = m.new_id and kind = 'published';
    if pv is not null then update public.usage set outfit_count = greatest(0, outfit_count - 1) where user_id = uid; end if;
    delete from public.outfits where id = m.new_id and owner = uid;
    if asset is not null then perform private.retire_preview(uid, asset); end if;
    outfits_n := outfits_n + 1;
  end loop;

  for m in select * from public.restore_map where job = p_job and kind = 'garment' and created order by new_id loop
    if not exists (select 1 from public.clothing_items where id = m.new_id and owner = uid) then continue; end if;
    if exists (select 1 from public.outfit_items where owner = uid and clothing_id = m.new_id) then
      kept_garments := kept_garments + 1; -- a look the job did not create uses it
      continue;
    end if;
    update public.clothing_items set archived_at = coalesce(archived_at, now()) where id = m.new_id and owner = uid;
    impact := private.deletion_impact(uid, m.new_id);
    perform public.purge_item(m.new_id, impact, gen_random_uuid());
    garments_n := garments_n + 1;
  end loop;

  for m in select * from public.restore_map where job = p_job and created and kind in ('tag', 'location', 'color') order by kind, new_id loop
    if (m.kind = 'tag' and (exists (select 1 from public.clothing_tags where owner = uid and tag_id = m.new_id) or exists (select 1 from public.outfit_tags where owner = uid and tag_id = m.new_id)))
       or (m.kind = 'location' and exists (select 1 from public.clothing_items where owner = uid and location_id = m.new_id))
       or (m.kind = 'color' and exists (select 1 from public.clothing_colors where owner = uid and color_id = m.new_id))
    then kept_dict := kept_dict + 1; continue; end if;
    execute format('delete from public.%I where id = $1 and owner = $2', case m.kind when 'tag' then 'tags' when 'location' then 'locations' else 'colors' end) using m.new_id, uid;
    dict_n := dict_n + 1;
  end loop;
  for m in select * from public.restore_map where job = p_job and created and kind = 'subcategory' order by new_id loop
    if exists (select 1 from public.clothing_items where owner = uid and subcategory_id = m.new_id) then kept_dict := kept_dict + 1; continue; end if;
    if exists (select 1 from public.subcategories where id = m.new_id and owner = uid) then perform public.delete_subcategory(m.new_id); dict_n := dict_n + 1; end if;
  end loop;
  for m in select * from public.restore_map where job = p_job and created and kind = 'category' order by new_id loop
    if exists (select 1 from public.clothing_items where owner = uid and category_id = m.new_id)
       or exists (select 1 from public.subcategories where owner = uid and parent_id = m.new_id) then kept_dict := kept_dict + 1; continue; end if;
    if exists (select 1 from public.categories where id = m.new_id and owner = uid) then perform public.delete_category(m.new_id); dict_n := dict_n + 1; end if;
  end loop;

  update public.restore_jobs set state = 'rolled_back', updated_at = now() where id = p_job;
  return jsonb_build_object('outfits', outfits_n, 'garments', garments_n, 'keptGarments', kept_garments, 'dictionary', dict_n, 'keptDictionary', kept_dict);
end $$;

revoke all on function private.restore_job(uuid, uuid), private.restore_id(uuid, text, text),
  public.restore_begin(text), public.restore_dictionaries(uuid, jsonb), public.restore_garment(uuid, text, uuid, jsonb),
  public.restore_outfit(uuid, text, jsonb), public.restore_settings(uuid, jsonb), public.restore_finish(uuid), public.restore_rollback(uuid)
  from public, anon, authenticated;
grant execute on function public.restore_begin(text), public.restore_dictionaries(uuid, jsonb), public.restore_garment(uuid, text, uuid, jsonb),
  public.restore_outfit(uuid, text, jsonb), public.restore_settings(uuid, jsonb), public.restore_finish(uuid), public.restore_rollback(uuid) to authenticated;
