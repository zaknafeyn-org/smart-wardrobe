begin;
select plan(28);

select tests.create_user('rf-a@example.test') as a \gset
select tests.create_user('rf-b@example.test') as b \gset
insert into public.allowlist (email_normalized) values ('rf-a@example.test'), ('rf-b@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();
update public.user_quotas set max_bytes = 100000 where user_id = :'a'::uuid;
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
insert into public.image_assets (id, owner, main_key, thumb_key, width, height, thumb_width, thumb_height, main_bytes, thumb_bytes, has_alpha, source_hash, encoded_hash)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, :'a', :'a' || '/img' || n || '/main.webp', :'a' || '/img' || n || '/thumb.webp', 100, 100, 50, 50, 1000, 200, true, repeat('a', 64), repeat('b', 64)
from generate_series(1, 4) n;
insert into public.clothing_items (id, owner, category_id, name, image_id) values
 ('00000000-0000-0000-0000-000000000001', :'a', :'cat', 'One', '40000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000002', :'a', :'cat', 'Two', '40000000-0000-0000-0000-000000000002');
create function pg_temp.doc(ids uuid[], title text) returns jsonb language sql as $$
  select jsonb_build_object('composition', jsonb_build_object('schemaVersion', 1, 'aspectRatio', '4:5', 'background', '#ffffff', 'items',
      (select jsonb_agg(jsonb_build_object('clothingId', g, 'centerX', 0.5, 'centerY', 0.5, 'width', 0.5, 'height', 0.5, 'rotation', 0, 'flipX', false, 'zIndex', n - 1) order by n)
       from unnest(ids) with ordinality t(g, n))),
    'meta', jsonb_build_object('title', title, 'seasons', '[]'::jsonb, 'favorite', false, 'tagIds', '[]'::jsonb))
$$;

-- publish once through the real functions
select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 0, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'Look')) as rev1 \gset
select tests.as_postgres();
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', :'rev1'::int, 1, 2000, 500);
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000001', 2000, 500, 100, 120, 50, 60, true, repeat('c', 64));
select id as p1 from public.reservations where operation_key = '50000000-0000-0000-0000-000000000001' \gset
select tests.as_user(:'a'::uuid);
select public.publish_outfit('10000000-0000-0000-0000-000000000001', :'rev1'::int, '50000000-0000-0000-0000-000000000001') as rev2 \gset
select public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->'composition' as comp0 \gset
select published_at::text as pat0 from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published' \gset
select outfit_count as oc0 from public.usage where user_id = :'a'::uuid \gset
select stored_bytes as sb0 from public.usage where user_id = :'a'::uuid \gset

select is((select preview_stale from public.list_outfits('published') limit 1), false, 'a fresh publication is not stale');
-- the image of garment One is replaced
select tests.as_postgres();
update public.clothing_items set image_id = '40000000-0000-0000-0000-000000000003' where id = '00000000-0000-0000-0000-000000000001';
select tests.as_user(:'a'::uuid);
select is((select preview_stale from public.list_outfits('published') limit 1), true, 'a replaced garment image makes the preview stale');

-- the draft moves on meanwhile: a refresh does not depend on it
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), :'rev2'::int, pg_temp.doc(array['00000000-0000-0000-0000-000000000001']::uuid[], 'Look edited')) as rev3 \gset

select tests.as_postgres();
select throws_ok(format($$select public.reserve_preview(%L, gen_random_uuid(), gen_random_uuid(), 1, 1, 2000, 500, interval '15 minutes', 'published')$$, :'a'), 'P0001', 'not_found', 'an unknown outfit has nothing to refresh');
select throws_ok(format($$select public.reserve_preview(%L, gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 1, 1, 2000, 500, interval '15 minutes', 'nonsense')$$, :'a'), 'P0001', 'invalid_selection', 'an unknown target is refused');
select throws_ok(format($$select public.reserve_preview(%L, gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 1, 2, 2000, 500, interval '15 minutes', 'published')$$, :'a'), 'P0001', 'renderer_outdated', 'the renderer version is still checked');
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 1, 1, 2000, 500, interval '15 minutes', 'published');
select is((select preview_assets from public.reservations where operation_key = '50000000-0000-0000-0000-000000000002'),
  array['40000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000002']::uuid[], 'it records the images of the PUBLISHED version as they are now');
select is((select preview_target from public.reservations where operation_key = '50000000-0000-0000-0000-000000000002'), 'published', 'and that it is for the publication');
select throws_ok(format($$select public.reserve_preview(%L, '50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 1, 1, 2000, 500, interval '15 minutes', 'draft')$$, :'a'), 'P0001', 'operation_conflict', 'an operation key keeps its target');

select tests.as_user(:'a'::uuid);
select throws_ok($$select public.refresh_preview('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002', (select published_at from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'))$$, 'P0001', 'conflict', 'refreshing before the preview is stored is refused');
select tests.as_postgres();
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000002', 2000, 500, 100, 120, 50, 60, true, repeat('d', 64));
select id as p2 from public.reservations where operation_key = '50000000-0000-0000-0000-000000000002' \gset
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.publish_outfit('10000000-0000-0000-0000-000000000001', %s, '50000000-0000-0000-0000-000000000002')$$, :'rev3'), 'P0001', 'conflict', 'a preview made for the publication cannot publish the draft');
select throws_ok($$select public.refresh_preview('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', (select published_at from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'))$$, 'P0001', 'conflict', 'a preview made for the draft cannot refresh the publication');
select tests.as_user(:'b'::uuid);
select throws_ok($$select public.refresh_preview('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002', (select published_at from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'))$$, 'P0001', 'not_found', 'another member cannot refresh it');
select tests.as_user(:'a'::uuid);

-- the garment image changes AGAIN before the refresh lands: it would be wrong at once
select tests.as_postgres();
update public.clothing_items set image_id = '40000000-0000-0000-0000-000000000004' where id = '00000000-0000-0000-0000-000000000001';
select tests.as_user(:'a'::uuid);
select throws_ok($$select public.refresh_preview('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002', (select published_at from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'))$$, 'P0001', 'conflict', 'a preview of images that changed again is refused');
select is((select preview_asset from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'), :'p1'::uuid, 'and nothing changed');
select tests.as_postgres();
update public.clothing_items set image_id = '40000000-0000-0000-0000-000000000003' where id = '00000000-0000-0000-0000-000000000001';
select tests.as_user(:'a'::uuid);

select public.refresh_preview('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002', (select published_at from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'));
select is((select preview_asset from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'), :'p2'::uuid, 'the publication has the new preview');
select is((select preview_stale from public.list_outfits('published') limit 1), false, 'which is not stale');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->'composition', :'comp0'::jsonb, 'the published composition is untouched');
select is((select published_at::text from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'), :'pat0', 'and so is the publication time');
select is((select revision from public.outfits where id = '10000000-0000-0000-0000-000000000001'), :'rev3'::int, 'the outfit revision did not move');
select is((select outfit_count from public.usage where user_id = :'a'::uuid), :'oc0'::int, 'it is still one published outfit');
select is((select state from public.image_assets where id = :'p1'::uuid), 'pending_delete', 'the old preview is retired');
select is((select stored_bytes - :'sb0'::bigint from public.usage where user_id = :'a'::uuid), 0::bigint, 'the owner pays for one preview, not two');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'draft'->'meta'->>'title', 'Look edited', 'the draft the member was writing is untouched');
select lives_ok($$select public.refresh_preview('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002', (select published_at from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'))$$, 'a repeated refresh is accepted');
select is((select preview_asset from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'), :'p2'::uuid, 'and changes nothing');

-- a draft with exactly the images of the new preview: only the target keeps that preview from publishing it
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), :'rev3'::int, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'Look again')) as rev4 \gset
select tests.as_postgres();
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', :'rev4'::int, 1, 2000, 500, interval '15 minutes', 'published');
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000003', 2000, 500, 100, 120, 50, 60, true, repeat('e', 64));
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.publish_outfit('10000000-0000-0000-0000-000000000001', %s, '50000000-0000-0000-0000-000000000003')$$, :'rev4'), 'P0001', 'conflict', 'even for the same images, a publication preview does not publish the draft');

-- another device republishes the SAME garments in a new layout while a refresh is being drawn: the old picture must not win
select tests.as_postgres();
update public.outfit_versions set published_at = now() - interval '1 day' where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published';
update public.clothing_items set image_id = '40000000-0000-0000-0000-000000000004' where id = '00000000-0000-0000-0000-000000000002';
select published_at as pat1 from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published' \gset
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 1, 1, 2000, 500, interval '15 minutes', 'published');
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000004', 2000, 500, 100, 120, 50, 60, true, repeat('f', 64));
select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), :'rev4'::int, jsonb_set(pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'Moved'), '{composition,items,0,centerX}', '0.1')) as rev5 \gset
select tests.as_postgres();
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', :'rev5'::int, 1, 2000, 500);
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000005', 2000, 500, 100, 120, 50, 60, true, repeat('9', 64));
select tests.as_user(:'a'::uuid);
select public.publish_outfit('10000000-0000-0000-0000-000000000001', :'rev5'::int, '50000000-0000-0000-0000-000000000005');
select throws_ok(format($$select public.refresh_preview('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000004', %L)$$, :'pat1'), 'P0001', 'conflict', 'a preview of a publication that was replaced meanwhile is refused, even for the same garment images');
select tests.as_postgres();
select is((select preview_asset from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'), (select asset_id from public.reservations where operation_key = '50000000-0000-0000-0000-000000000005'), 'and the newer publication keeps its own preview');

select * from finish();
rollback;
