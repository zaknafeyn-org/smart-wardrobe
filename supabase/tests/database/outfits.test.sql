begin;
select plan(62);

select tests.create_user('of-a@example.test') as a \gset
select tests.create_user('of-b@example.test') as b \gset
insert into public.allowlist (email_normalized) values ('of-a@example.test'), ('of-b@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
select id as catb from public.categories where owner = :'b'::uuid and seed_key = 'tops' \gset
insert into public.clothing_items (id, owner, category_id, name) values
 ('00000000-0000-0000-0000-000000000001', :'a', :'cat', 'One'), ('00000000-0000-0000-0000-000000000002', :'a', :'cat', 'Two'),
 ('00000000-0000-0000-0000-000000000003', :'a', :'cat', 'Three'), ('00000000-0000-0000-0000-000000000004', :'a', :'cat', 'Four'),
 ('00000000-0000-0000-0000-0000000000b1', :'b', :'catb', 'Foreign');
update public.clothing_items set archived_at = now() where id = '00000000-0000-0000-0000-000000000004';
insert into public.tags (owner, label) values (:'a', 'Work'), (:'b', 'Theirs');
select id as t_work from public.tags where owner = :'a'::uuid \gset
select id as t_theirs from public.tags where owner = :'b'::uuid \gset

-- A document from garment ids, stacked in the order given, with awkward floats on the first layer.
create function pg_temp.mk(ids uuid[], ratio text default '4:5', title text default null, tags uuid[] default '{}') returns jsonb language sql set extra_float_digits = 1 as $$
  select jsonb_build_object(
    'composition', jsonb_build_object('schemaVersion', 1, 'aspectRatio', ratio, 'background', '#ffffff', 'items',
      (select jsonb_agg(jsonb_build_object('clothingId', g, 'centerX', case when n = 1 then (0.1::float8 + 0.2::float8) else 0.5 end, 'centerY', case when n = 1 then (1.0::float8 / 3) else 0.5 end,
         'width', 0.5, 'height', case when n = 1 then 0.4999999999999999::float8 else 0.5 end, 'rotation', case when n = 1 then (-179.99999999999997)::float8 else 0 end,
         'flipX', n = 1, 'zIndex', n - 1) order by n) from unnest(ids) with ordinality as t(g, n))),
    'meta', jsonb_build_object('title', title, 'seasons', '["summer"]'::jsonb, 'favorite', true, 'tagIds', to_jsonb(tags)))
$$;
select pg_temp.mk(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003']::uuid[], '4:5', 'Look', array[:'t_work'::uuid]) as doc3 \gset
select pg_temp.mk(array['00000000-0000-0000-0000-000000000002']::uuid[]) as doc1 \gset

-- ---- create, replay, stale
select tests.as_user(:'a'::uuid);
select is(public.save_draft('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 0, :'doc3'::jsonb), 1, 'a new outfit starts at revision 1');
select is(public.save_draft('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 0, :'doc3'::jsonb), 1, 'replaying the operation returns the same revision');
select tests.as_postgres();
select is((select count(*)::int from public.outfit_ops where op_key = '20000000-0000-0000-0000-000000000001'), 1, 'and logs it once');
select tests.as_user(:'a'::uuid);
select throws_ok($$select public.save_draft('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 0, '{}'::jsonb)$$, 'P0001', 'operation_conflict', 'an operation key cannot be reused for another outfit');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 0, %L::jsonb)$$, :'doc3'), 'P0001', 'stale', 'a save with an outdated revision is refused');
select is(public.save_draft('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 1, :'doc1'::jsonb), 2, 'the next save bumps the revision');
select is((select jsonb_array_length(public.get_outfit('10000000-0000-0000-0000-000000000001')->'draft'->'composition'->'items')), 1, 'and replaces the layers');
select is((select count(*)::int from public.outfits where owner = :'a'::uuid), 1, 'there is still one outfit');

-- ---- byte-stable round trip
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 2, :'doc3'::jsonb) as r3 \gset
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'draft'->'composition', (:'doc3'::jsonb)->'composition', 'composition loads exactly as saved');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'draft'->'composition'->'items'->0->>'centerX', '0.30000000000000004', 'doubles keep every digit');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'draft'->'composition'->'items'->0->>'rotation', '-179.99999999999997', 'including rotations');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'draft'->'meta'->>'title', 'Look', 'metadata is stored');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'draft'->'meta'->'tagIds', to_jsonb(array[:'t_work'::uuid]), 'and tags');

-- ---- rules, atomic on failure
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, jsonb_set(:'doc3'::jsonb, '{composition,items}', '[]')), 'P0001', 'invalid_composition', 'an empty composition is never saved');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, jsonb_set(:'doc3'::jsonb, '{composition,items,1,clothingId}', to_jsonb('00000000-0000-0000-0000-000000000001'::text))), 'P0001', 'invalid_composition', 'one layer per garment');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, jsonb_set(:'doc3'::jsonb, '{composition,items,2,zIndex}', '5')), 'P0001', 'invalid_composition', 'stacking must be contiguous');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, jsonb_set(:'doc3'::jsonb, '{composition,aspectRatio}', '"16:9"')), 'P0001', 'invalid_composition', 'only the three ratios');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, jsonb_set(:'doc3'::jsonb, '{composition,items,0,width}', '0')), 'P0001', 'invalid_composition', 'a layer needs a positive size');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, jsonb_set(:'doc3'::jsonb, '{composition,background}', '"blue"')), 'P0001', 'invalid_composition', 'the background is a hex color or transparent');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, jsonb_set(:'doc3'::jsonb, '{composition,items,0,centerX}', '2')), 'P0001', 'invalid_composition', 'a layer stays inside the frame');
select is((select count(*)::int from public.outfits where id = '10000000-0000-0000-0000-000000000003'), 0, 'a refused save created nothing');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, pg_temp.mk(array(select gen_random_uuid() from generate_series(1, 31)))), 'P0001', 'invalid_composition', 'at most thirty layers');

select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, pg_temp.mk(array['00000000-0000-0000-0000-0000000000b1']::uuid[])), 'P0001', 'invalid_reference', 'another owner''s garment is refused');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, pg_temp.mk(array[gen_random_uuid()])), 'P0001', 'invalid_reference', 'an unknown garment is refused');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, pg_temp.mk(array['00000000-0000-0000-0000-000000000001']::uuid[], '4:5', null, array[:'t_theirs'::uuid])), 'P0001', 'invalid_reference', 'another owner''s tag is refused');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000003', gen_random_uuid(), 0, %L::jsonb)$$, pg_temp.mk(array['00000000-0000-0000-0000-000000000004']::uuid[])), 'P0001', 'archived_garment', 'an archived garment cannot be newly placed');

-- ---- archived garments may stay
select tests.as_postgres();
update public.clothing_items set archived_at = now() where id = '00000000-0000-0000-0000-000000000001';
select tests.as_user(:'a'::uuid);
select is(public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 3, :'doc3'::jsonb), 4, 'an archived garment already in the outfit is retained');
select is(public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 4, pg_temp.mk(array['00000000-0000-0000-0000-000000000002']::uuid[])), 5, 'it can be removed');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 5, %L::jsonb)$$, :'doc3'), 'P0001', 'archived_garment', 'but once removed it cannot be put back');

-- ---- published versions are never touched by draft saves
select tests.as_postgres();
insert into public.outfit_versions (id, owner, outfit, kind, title, ratio, background, preview_key) values
  ('30000000-0000-0000-0000-000000000001', :'a', '10000000-0000-0000-0000-000000000001', 'published', 'Live look', '1:1', null, 'p/key.webp');
insert into public.outfit_items (owner, version, clothing_id, center_x, center_y, width, height, rotation, flip_x, z)
  values (:'a', '30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 0.25, 0.75, 0.5, 0.5, 12.5, true, 0);
update public.outfits set revision = revision + 1 where id = '10000000-0000-0000-0000-000000000001';
select tests.as_user(:'a'::uuid);
select (public.get_outfit('10000000-0000-0000-0000-000000000001')->'published')::text as pub_before \gset
select public.get_outfit('10000000-0000-0000-0000-000000000001')->>'revision' as rev \gset
select is(public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), :'rev'::integer, pg_temp.mk(array['00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003']::uuid[], '5:4', 'Edited')), :'rev'::integer + 1, 'editing a published outfit saves a draft');
select is((public.get_outfit('10000000-0000-0000-0000-000000000001')->'published')::text, :'pub_before', 'and leaves the publication byte-identical');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'draft'->'composition'->>'aspectRatio', '5:4', 'the draft carries the edit');

-- ---- listing
select is((select count(*)::int from public.list_outfits('published')), 1, 'the grid lists the last publication');
select is((select title from public.list_outfits('published')), 'Live look', 'with the published fields, not the draft''s');
select ok((select has_draft and has_published from public.list_outfits('published')), 'and flags the pending draft');
select is((select title from public.list_outfits('drafts')), 'Edited', 'the drafts view lists the draft');
select throws_ok($$select * from public.list_outfits('everything')$$, 'P0001', 'invalid_selection', 'unknown views are refused');

select public.save_draft('10000000-0000-0000-0000-000000000011', gen_random_uuid(), 0, :'doc1'::jsonb);
select public.save_draft('10000000-0000-0000-0000-000000000012', gen_random_uuid(), 0, :'doc1'::jsonb);
select public.save_draft('10000000-0000-0000-0000-000000000013', gen_random_uuid(), 0, :'doc1'::jsonb);
-- everything in this test shares one transaction timestamp, so paging must break ties by id
select array_agg(id order by updated_at desc, id desc) as full_order from public.list_outfits('drafts', null, null, null, 50) \gset
select id as c1 from public.list_outfits('drafts', null, null, null, 1) order by updated_at desc, id desc limit 1 \gset
select cursor_key as k1 from public.list_outfits('drafts', null, null, null, 1) order by updated_at desc, id desc limit 1 \gset
select is((select count(*)::int from public.list_outfits('drafts', null, null, null, 1)), 2, 'a page carries one extra row to say there is more');
select is((select array_agg(id order by updated_at desc, id desc) from (select id, updated_at from public.list_outfits('drafts', null, :'k1', :'c1'::uuid, 50) order by updated_at desc, id desc) r),
  (select (:'full_order'::uuid[])[2:]), 'the cursor continues exactly after the last shown row');
select is((select count(*)::int from public.list_outfits('drafts', true)), 4, 'favorites filter keeps favorites only');

select is((select count(*)::int from public.garments_for(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000b1']::uuid[])), 2, 'garments for a loaded outfit include archived ones and never another owner''s');
select ok((select archived from public.garments_for(array['00000000-0000-0000-0000-000000000004']::uuid[])), 'with the archived flag');

-- ---- ownership and grants
select tests.as_user(:'b'::uuid);
select is(public.get_outfit('10000000-0000-0000-0000-000000000001'), null, 'another member cannot read the outfit');
select is((select count(*)::int from public.list_outfits('drafts')), 0, 'or list it');
select throws_ok($$select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 0, '{"composition":{"items":[]}}'::jsonb)$$, 'P0001', null, 'a foreign outfit id is never confirmed or overwritten');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 0, %L::jsonb)$$, pg_temp.mk(array['00000000-0000-0000-0000-0000000000b1']::uuid[])), 'P0001', 'not_found', 'it looks the same as an unknown id');
select throws_ok($$select public.discard_draft('10000000-0000-0000-0000-000000000001', 1)$$, 'P0001', 'not_found', 'nor can it be discarded');
select throws_ok($$update public.outfits set revision = 99$$, '42501', null, 'tables are read-only to members');
select tests.as_anon();
select throws_ok($$select public.save_draft(gen_random_uuid(), gen_random_uuid(), 0, '{}'::jsonb)$$, '42501', null, 'anonymous callers have no access');
select tests.as_postgres();
select is((select count(*)::int from public.outfits where id = '10000000-0000-0000-0000-000000000001' and owner = :'a'::uuid), 1, 'and the foreign attempts changed nothing');

-- ---- limit, discard, delete
select tests.as_postgres();
update public.user_quotas set max_outfits = 5 where user_id = :'a'::uuid;
select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000014', gen_random_uuid(), 0, :'doc1'::jsonb);
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000015', gen_random_uuid(), 0, %L::jsonb)$$, :'doc1'), 'P0001', 'outfit_limit', 'the outfit limit counts every outfit record, drafts included');
select public.get_outfit('10000000-0000-0000-0000-000000000014')->>'revision' as r14 \gset
select ok(public.save_draft('10000000-0000-0000-0000-000000000014', gen_random_uuid(), :'r14'::integer, :'doc1'::jsonb) > 0, 'an existing outfit can still be saved at the limit');
select throws_ok($$select public.discard_draft('10000000-0000-0000-0000-000000000014', 1)$$, 'P0001', 'stale', 'discarding checks the revision');
select public.get_outfit('10000000-0000-0000-0000-000000000014')->>'revision' as r14 \gset
select is(public.discard_draft('10000000-0000-0000-0000-000000000014', :'r14'::integer), 0, 'discarding a draft-only outfit removes the outfit');
select is(public.get_outfit('10000000-0000-0000-0000-000000000014'), null, 'for good');
select throws_ok(format($$select public.save_draft('10000000-0000-0000-0000-000000000014', gen_random_uuid(), %s, %L::jsonb)$$, :'r14', :'doc1'), 'P0001', 'not_found', 'a save into the deleted draft is refused, never recreated');
select public.get_outfit('10000000-0000-0000-0000-000000000001')->>'revision' as r1 \gset
select is(public.discard_draft('10000000-0000-0000-0000-000000000001', :'r1'::integer), :'r1'::integer + 1, 'discarding the draft of a published outfit keeps the outfit');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'draft', 'null'::jsonb, 'without a draft');
select is((public.get_outfit('10000000-0000-0000-0000-000000000001')->'published')::text, :'pub_before', 'and with the publication unchanged');
select tests.as_postgres();
update public.usage set outfit_count = 1 where user_id = :'a'::uuid;
select tests.as_user(:'a'::uuid);
select public.get_outfit('10000000-0000-0000-0000-000000000001')->>'revision' as r1 \gset
select lives_ok(format($$select public.delete_outfit('10000000-0000-0000-0000-000000000001', %s)$$, :'r1'), 'a whole outfit can be deleted');
select tests.as_postgres();
select is((select count(*)::int from public.outfit_items where version = '30000000-0000-0000-0000-000000000001'), 0, 'its layers go with it');
select is((select outfit_count from public.usage where user_id = :'a'::uuid), 0, 'and the published count drops');

select * from finish();
rollback;
