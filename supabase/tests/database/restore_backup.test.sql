begin;
select plan(33);

select tests.create_user('rb-a@example.test') as a \gset
select tests.create_user('rb-b@example.test') as b \gset
insert into public.allowlist (email_normalized) values ('rb-a@example.test'), ('rb-b@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();

-- member A has an existing "Tops" category, a tag "office", and a garment that must never be touched
select tests.as_postgres();
select id as a_tops from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
insert into public.tags (id, owner, label) values ('00000000-0000-0000-0000-0000000000a1', :'a', 'office');
insert into public.clothing_items (id, owner, category_id, name, created_at) values ('00000000-0000-0000-0000-0000000000a2', :'a', :'a_tops', 'Existing', now() - interval '1 day');

select tests.as_user(:'a'::uuid);
select is(jsonb_array_length(public.restore_begin(repeat('a', 64))->'map'), 0, 'a new restore starts with an empty map');
select public.restore_begin(repeat('a', 64))->>'job' as job \gset
select is(public.restore_begin(repeat('a', 64))->>'job', :'job', 'starting the same backup again resumes the open job');
select is((select count(*)::int from public.restore_jobs where owner = :'a'::uuid), 1, 'and creates no second job');
select throws_ok($$select public.restore_begin('nothex')$$, 'P0001', 'invalid_selection', 'a malformed backup hash is refused');

-- dictionaries: one mapped to an existing entry, others created
select public.restore_dictionaries(:'job'::uuid, jsonb_build_object(
  'categories', jsonb_build_array(jsonb_build_object('local', 'c1', 'label', 'Tops', 'mapTo', :'a_tops'), jsonb_build_object('local', 'c2', 'label', 'Capes')),
  'subcategories', jsonb_build_array(jsonb_build_object('local', 's1', 'parent', 'c2', 'label', 'Short capes')),
  'tags', jsonb_build_array(jsonb_build_object('local', 't1', 'label', 'office', 'mapTo', '00000000-0000-0000-0000-0000000000a1'), jsonb_build_object('local', 't2', 'label', 'party')),
  'locations', jsonb_build_array(jsonb_build_object('local', 'l1', 'label', 'Attic')),
  'colors', jsonb_build_array(jsonb_build_object('local', 'k1', 'label', 'Teal', 'hex', '#008080'))));
select is((select new_id from public.restore_map where job = :'job'::uuid and local_id = 'c1'), :'a_tops'::uuid, 'a category mapped by the member points at the existing one');
select is((select created from public.restore_map where job = :'job'::uuid and local_id = 'c1'), false, 'and is recorded as not created by the job');
select is((select count(*)::int from public.categories where owner = :'a'::uuid and label = 'Capes'), 1, 'an unmapped category is created');
select is((select count(*)::int from public.tags where owner = :'a'::uuid and label = 'office'), 1, 'a mapped tag creates no duplicate');
select public.restore_dictionaries(:'job'::uuid, jsonb_build_object('tags', jsonb_build_array(jsonb_build_object('local', 't2', 'label', 'party'))));
select is((select count(*)::int from public.tags where owner = :'a'::uuid and label = 'party'), 1, 'replaying a dictionary step creates nothing twice');
select throws_ok(format($f$select public.restore_dictionaries(%L, '{"tags":[{"local":"tx","label":"x","mapTo":"00000000-0000-0000-0000-0000000000ff"}]}')$f$, :'job'), 'P0001', 'invalid_reference', 'mapping to an id the member does not own is refused');
select throws_ok(format($f$select public.restore_dictionaries(%L, '{"tags":[{"local":"tz","label":"office"}]}')$f$, :'job'), 'P0001', 'duplicate_name', 'an unmapped name that already exists is a conflict, never a silent merge');

-- garments: created through the normal path (a fixture row stands in for the upload), then described
select tests.as_postgres();
insert into public.clothing_items (id, owner, category_id, name) values
  ('00000000-0000-0000-0000-0000000000b1', :'a', :'a_tops', 'tmp1'), ('00000000-0000-0000-0000-0000000000b2', :'a', :'a_tops', 'tmp2');
select tests.as_user(:'a'::uuid);
select public.restore_garment(:'job'::uuid, 'g1', '00000000-0000-0000-0000-0000000000b1', '{"name":"Red tee","categoryId":"c1","subcategoryId":null,"size":"M","brand":"Zara","notes":"n","locationId":"l1","seasons":["summer"],"favorite":true,"archived":false,"tagIds":["t1","t2"],"colorIds":["k1"],"palette":["red"]}'::jsonb);
select public.restore_garment(:'job'::uuid, 'g2', '00000000-0000-0000-0000-0000000000b2', '{"name":"Old cape","categoryId":"c2","subcategoryId":"s1","size":null,"brand":null,"notes":null,"locationId":null,"seasons":[],"favorite":false,"archived":true,"tagIds":[],"colorIds":[],"palette":[]}'::jsonb);
select is((select name || '/' || size || '/' || coalesce(brand, '') from public.clothing_items where id = '00000000-0000-0000-0000-0000000000b1'), 'Red tee/M/Zara', 'the garment gets its attributes');
select is((select count(*)::int from public.clothing_tags where item_id = '00000000-0000-0000-0000-0000000000b1'), 2, 'and its tags, one of them the mapped existing tag');
select is((select archived_at is not null from public.clothing_items where id = '00000000-0000-0000-0000-0000000000b2'), true, 'an archived garment is restored archived');
select is(public.restore_garment(:'job'::uuid, 'g1', '00000000-0000-0000-0000-0000000000b1', '{}'::jsonb), '00000000-0000-0000-0000-0000000000b1'::uuid, 'replaying a garment returns the same id');
select throws_ok(format($f$select public.restore_garment(%L, 'g9', '00000000-0000-0000-0000-0000000000a2', '{"name":"x","categoryId":"c1"}')$f$, :'job'), 'P0001', 'conflict', 'a garment that existed before the job can never be adopted and overwritten');
select is((select name from public.clothing_items where id = '00000000-0000-0000-0000-0000000000a2'), 'Existing', 'and is untouched');

-- outfits: archived garment referenced, published + draft
select public.restore_outfit(:'job'::uuid, 'o1', '{
 "published":{"meta":{"title":"Look","seasons":[],"favorite":false,"tagIds":["t1"]},"publishedAt":"2026-05-01T10:00:00Z","composition":{"schemaVersion":1,"aspectRatio":"4:5","background":null,"items":[
   {"clothingId":"g1","centerX":0.3,"centerY":0.4,"width":0.5,"height":0.5,"rotation":10,"flipX":false,"zIndex":0},
   {"clothingId":"g2","centerX":0.6,"centerY":0.6,"width":0.4,"height":0.4,"rotation":-5,"flipX":true,"zIndex":1}]}},
 "draft":{"meta":{"title":"Look v2","seasons":[],"favorite":true,"tagIds":[]},"composition":{"schemaVersion":1,"aspectRatio":"1:1","background":"#ffffff","items":[
   {"clothingId":"g1","centerX":0.5,"centerY":0.5,"width":0.6,"height":0.6,"rotation":0,"flipX":false,"zIndex":0}]}}}'::jsonb) as oid \gset
select is((select count(*)::int from public.outfit_versions where outfit = :'oid'::uuid), 2, 'the outfit has its published and draft versions');
select is((select published_at from public.outfit_versions where outfit = :'oid'::uuid and kind = 'published'), '2026-05-01T10:00:00Z'::timestamptz, 'the publication time is kept');
select is((select count(*)::int from public.outfit_items i join public.outfit_versions v on v.id = i.version where v.outfit = :'oid'::uuid and v.kind = 'published'), 2, 'placements are restored, one on an archived garment');
select is((select outfit_count from public.usage where user_id = :'a'::uuid), 1, 'one published outfit is counted');
select is(public.restore_outfit(:'job'::uuid, 'o1', '{}'::jsonb), :'oid'::uuid, 'replaying an outfit adds nothing');
select throws_ok(format($f$select public.restore_outfit(%L, 'o2', '{"draft":{"meta":{"tagIds":[]},"composition":{"aspectRatio":"4:5","items":[{"clothingId":"zzz","centerX":0.5,"centerY":0.5,"width":0.5,"height":0.5,"rotation":0,"zIndex":0}]}}}')$f$, :'job'), 'P0001', 'invalid_reference', 'a placement naming a garment this restore never made is refused');

-- another member cannot see or drive the job
select tests.as_user(:'b'::uuid);
select is((select count(*)::int from public.restore_jobs), 0, 'another member cannot read the job');
select throws_ok(format($f$select public.restore_finish(%L)$f$, :'job'), 'P0001', 'not_found', 'nor finish it');

-- rollback removes only what the job made
select tests.as_user(:'a'::uuid);
select (select count(*)::int from public.clothing_items where owner = :'a'::uuid) as items_before, (select item_count from public.usage where user_id = :'a'::uuid) as usage_before \gset
select public.restore_rollback(:'job'::uuid)::text as res \gset
select is((:'res'::jsonb)->>'garments', '2', 'the rollback reports the two garments it created');
select is((select count(*)::int from public.clothing_items where id in ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2')), 0, 'and they are gone, archived one included');
select is((select count(*)::int from public.clothing_items where owner = :'a'::uuid), :'items_before'::int - 2, 'nothing else was removed');
select is((select count(*)::int from public.categories where owner = :'a'::uuid and label = 'Capes'), 0, 'the category it created is gone, with its subcategory');
select is((select count(*)::int from public.tags where owner = :'a'::uuid and label = 'party'), 0, 'and the tag it created');
select is((select count(*)::int from public.outfits where owner = :'a'::uuid), 0, 'the rollback removed the outfit it created');
select is((select count(*)::int from public.clothing_items where id = '00000000-0000-0000-0000-0000000000a2'), 1, 'and kept the garment that was already there');
select is((select count(*)::int from public.tags where owner = :'a'::uuid and label = 'office'), 1, 'and the tag that was mapped');

select * from finish();
rollback;
