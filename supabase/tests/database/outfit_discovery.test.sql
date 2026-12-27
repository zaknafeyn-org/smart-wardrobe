begin;
select plan(39);

select tests.create_user('od-a@example.test') as a \gset
select tests.create_user('od-b@example.test') as b \gset
insert into public.allowlist (email_normalized) values ('od-a@example.test'), ('od-b@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
select id as catb from public.categories where owner = :'b'::uuid and seed_key = 'tops' \gset
insert into public.image_assets (id, owner, main_key, thumb_key, width, height, thumb_width, thumb_height, main_bytes, thumb_bytes, has_alpha, source_hash, encoded_hash)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, :'a', :'a' || '/i' || n || '/main.webp', :'a' || '/i' || n || '/thumb.webp', 100, 100, 50, 50, 1000, 200, true, repeat('a', 64), repeat('b', 64)
from generate_series(1, 4) n;
insert into public.clothing_items (id, owner, category_id, name, image_id) values
 ('00000000-0000-0000-0000-000000000001', :'a', :'cat', 'Shirt', '40000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000002', :'a', :'cat', 'Jeans', '40000000-0000-0000-0000-000000000002'),
 ('00000000-0000-0000-0000-000000000003', :'a', :'cat', 'Coat', '40000000-0000-0000-0000-000000000003'),
 ('00000000-0000-0000-0000-000000000004', :'a', :'cat', 'Unused', '40000000-0000-0000-0000-000000000004'),
 ('00000000-0000-0000-0000-0000000000b1', :'b', :'catb', 'Foreign', null);
insert into public.tags (owner, label) values (:'a', 'Work');
select id as t_work from public.tags where owner = :'a'::uuid \gset

select format($f$
create function pg_temp.doc(ids uuid[], title text) returns jsonb language sql as $$
  select jsonb_build_object('composition', jsonb_build_object('schemaVersion', 1, 'aspectRatio', '5:4', 'background', null, 'items',
      (select jsonb_agg(jsonb_build_object('clothingId', g, 'centerX', 0.25 + n / 10.0, 'centerY', 0.5, 'width', 0.5, 'height', 0.5, 'rotation', 10 * n, 'flipX', n = 2, 'zIndex', n - 1) order by n)
       from unnest(ids) with ordinality t(g, n))),
    'meta', jsonb_build_object('title', title, 'seasons', '["summer"]'::jsonb, 'favorite', true, 'tagIds', jsonb_build_array(%L)))
$$
$f$, :'t_work') \gexec
-- O1: published (shirt, jeans). O2: draft only (shirt, coat). O3: published (coat) with a newer draft that adds the unused garment.
-- O4: published (shirt).
select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 0, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'One')) as r1 \gset
select public.save_draft('10000000-0000-0000-0000-000000000002', gen_random_uuid(), 0, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003']::uuid[], 'Two'));
select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, pg_temp.doc(array['00000000-0000-0000-0000-000000000003']::uuid[], 'Three')) as r3 \gset
select public.save_draft('10000000-0000-0000-0000-000000000004', gen_random_uuid(), 0, pg_temp.doc(array['00000000-0000-0000-0000-000000000001']::uuid[], 'Four'));
-- publish as the postgres role would see them: flip the draft (publication itself is covered in publish_outfit.test.sql)
select tests.as_postgres();
update public.outfit_versions set kind = 'published', published_at = now()
  where outfit in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000004');
update public.usage set outfit_count = 3 where user_id = :'a'::uuid;
select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), :'r3'::int, pg_temp.doc(array['00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004']::uuid[], 'Three v2'));

-- ---- find by garment
select is((select count(*)::int from public.list_outfits('published', null, null, null, 25, array['00000000-0000-0000-0000-000000000001']::uuid[])), 2, 'two published outfits contain the shirt');
select is((select string_agg(title, ',' order by title) from public.list_outfits('published', null, null, null, 25, array['00000000-0000-0000-0000-000000000001']::uuid[])), 'Four,One', 'not the draft-only outfit that also has it');
select is((select count(*)::int from public.list_outfits('published', null, null, null, 25, array['00000000-0000-0000-0000-000000000004']::uuid[])), 0, 'a garment only in a newer draft is not found in published outfits');
select is((select count(*)::int from public.list_outfits('drafts', null, null, null, 25, array['00000000-0000-0000-0000-000000000004']::uuid[])), 1, 'but it is found among drafts');
select is((select count(*)::int from public.list_outfits('published', null, null, null, 25, array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'all')), 1, 'with match all, every garment must be present');
select is((select count(*)::int from public.list_outfits('published', null, null, null, 25, array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003']::uuid[], 'all')), 0, 'and none matches when they never appear together in a publication');
select is((select string_agg(title, ',' order by title) from public.list_outfits('published', null, null, null, 25, array['00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003']::uuid[])), 'One,Three', 'by default any selected garment matches (jeans or coat, published only)');
select throws_ok($$select * from public.list_outfits('published', null, null, null, 25, array[gen_random_uuid()], 'some')$$, 'P0001', 'invalid_selection', 'an unknown match mode is refused');
select is((select count(*)::int from public.list_outfits('published', null, null, null, 25, array['00000000-0000-0000-0000-0000000000b1']::uuid[])), 0, 'another owner''s garment finds nothing');
select throws_ok($$select * from public.list_outfits('published', null, null, null, 25, (select array_agg(gen_random_uuid()) from generate_series(1, 11)))$$, 'P0001', 'invalid_selection', 'at most ten garments');
select is((select count(*)::int from public.list_outfits('published')), 3, 'without a garment filter the grid is unchanged');

-- ---- usage filter and sorts (published outfits only)
create function pg_temp.names(sort text, usage text, lim int default 25) returns text language sql as $$
  select string_agg(name, ',') from public.list_items(false, null, null, null, null, null, null, null, null, null, null, sort, null, null, lim, null, usage) i
$$;
select is(pg_temp.names('name_asc', 'used'), 'Coat,Jeans,Shirt', 'used garments are those in a published outfit; a draft alone does not count');
select is(pg_temp.names('name_asc', 'unused'), 'Unused', 'unused garments are the rest');
select is(pg_temp.names('name_asc', null), 'Coat,Jeans,Shirt,Unused', 'no usage filter lists everything');
select is(pg_temp.names('name_asc', 'whatever'), 'Coat,Jeans,Shirt,Unused', 'an unknown usage value is no filter');
select is(pg_temp.names('used_desc', null), 'Shirt,Coat,Jeans,Unused', 'most used first, ties by id');
select is(pg_temp.names('used_asc', null), 'Unused,Jeans,Coat,Shirt', 'least used first');
-- keyset paging over the count
select cursor_key as ck, id as cid from public.list_items(false, null, null, null, null, null, null, null, null, null, null, 'used_desc', null, null, 2, null, null) offset 1 limit 1 \gset
select is((select string_agg(name, ',') from public.list_items(false, null, null, null, null, null, null, null, null, null, null, 'used_desc', :'ck', :'cid'::uuid, 25, null, null)), 'Jeans,Unused', 'a page continues exactly after the cursor in count order');
select is(pg_temp.names('used_desc', 'used', 2), 'Shirt,Coat,Jeans', 'sort and filter combine (a page carries one extra row)');

-- ---- duplicate
select public.duplicate_outfit('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000d1', '60000000-0000-0000-0000-000000000001') as d1 \gset
select is((:'d1'::jsonb)->>'revision', '1', 'a copy starts at revision 1');
select is((:'d1'::jsonb)->>'omitted', '0', 'with nothing left out');
select is(public.get_outfit('10000000-0000-0000-0000-0000000000d1')->'draft'->'composition', public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->'composition', 'it has the published composition exactly');
select is(public.get_outfit('10000000-0000-0000-0000-0000000000d1')->'draft'->'meta', public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->'meta', 'and the same details and tags');
select is(public.get_outfit('10000000-0000-0000-0000-0000000000d1')->'published', 'null'::jsonb, 'but it is a private draft');
select is((public.duplicate_outfit('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000d1', '60000000-0000-0000-0000-000000000001'))::text, (:'d1'::jsonb)::text, 'repeating the request returns the same answer');
select is((select count(*)::int from public.outfits where owner = :'a'::uuid), 5, 'and creates no second copy');
select public.duplicate_outfit('10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-0000000000d3', gen_random_uuid());
select is(jsonb_array_length(public.get_outfit('10000000-0000-0000-0000-0000000000d3')->'draft'->'composition'->'items'), 1, 'a copy starts from the publication, not from a newer draft');
select public.duplicate_outfit('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000d2', gen_random_uuid());
select is(jsonb_array_length(public.get_outfit('10000000-0000-0000-0000-0000000000d2')->'draft'->'composition'->'items'), 2, 'and from the draft when there is no publication');
select is((select outfit_count from public.usage where user_id = :'a'::uuid), 3, 'copies are not published outfits');
select throws_ok($$select public.duplicate_outfit('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000d1', gen_random_uuid())$$, 'P0001', 'operation_conflict', 'an id that is already taken is not reused');
select throws_ok($$select public.duplicate_outfit(gen_random_uuid(), gen_random_uuid(), gen_random_uuid())$$, 'P0001', 'not_found', 'an unknown outfit cannot be copied');
select tests.as_user(:'b'::uuid);
select throws_ok($$select public.duplicate_outfit('10000000-0000-0000-0000-000000000001', gen_random_uuid(), gen_random_uuid())$$, 'P0001', 'not_found', 'nor can another member''s');
select tests.as_user(:'a'::uuid);

-- archived garments are left out, counted, and a copy with none left is refused
select tests.as_postgres();
update public.clothing_items set archived_at = now() where id = '00000000-0000-0000-0000-000000000002';
select tests.as_user(:'a'::uuid);
select public.duplicate_outfit('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000e1', gen_random_uuid()) as e1 \gset
select is((:'e1'::jsonb)->>'omitted', '1', 'an archived garment is left out and counted');
select is((select jsonb_agg(x->>'clothingId') from jsonb_array_elements(public.get_outfit('10000000-0000-0000-0000-0000000000e1')->'draft'->'composition'->'items') x), '["00000000-0000-0000-0000-000000000001"]'::jsonb, 'the copy holds only the active garment');
select is(public.get_outfit('10000000-0000-0000-0000-0000000000e1')->'draft'->'composition'->'items'->0->>'zIndex', '0', 'the rest keep a contiguous stack');
select is(jsonb_array_length(public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->'composition'->'items'), 2, 'the original keeps the archived garment');
select tests.as_postgres();
update public.clothing_items set archived_at = now() where id = '00000000-0000-0000-0000-000000000001';
select tests.as_user(:'a'::uuid);
select throws_ok($$select public.duplicate_outfit('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000e2', gen_random_uuid())$$, 'P0001', 'no_active_garments', 'a copy with no active garment is refused');
select is((select count(*)::int from public.outfits where id = '10000000-0000-0000-0000-0000000000e2'), 0, 'and creates nothing');
select tests.as_postgres();
update public.user_quotas set max_outfits = (select count(*) from public.outfits where owner = :'a'::uuid) where user_id = :'a'::uuid;
select tests.as_user(:'a'::uuid);
select throws_ok($$select public.duplicate_outfit('10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-0000000000e3', gen_random_uuid())$$, 'P0001', 'outfit_limit', 'copies respect the outfit limit');

select * from finish();
rollback;
