begin;
select plan(56);

select tests.create_user('pb-a@example.test') as a \gset
select tests.create_user('pb-b@example.test') as b \gset
insert into public.allowlist (email_normalized) values ('pb-a@example.test'), ('pb-b@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();
update public.user_quotas set max_bytes = 100000 where user_id = :'a'::uuid;
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset

-- Two garments with images, and two spare images to swap in.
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
select count(*)::int as items0 from public.usage where user_id = :'a'::uuid \gset
select item_count as ic0, stored_bytes as sb0, reserved_bytes as rb0 from public.usage where user_id = :'a'::uuid \gset
select stored_items as gsi0, stored_bytes as gsb0, reserved_bytes as grb0 from public.global_capacity \gset

select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 0, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], null)) as rev1 \gset

-- ---- the preview functions are service-only
select throws_ok(format($$select public.reserve_preview(%L, gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 1, 1, 2000, 500)$$, :'a'), '42501', null, 'an owner cannot reserve a preview');
select throws_ok(format($$select public.finalize_preview(%L, gen_random_uuid(), 1, 1, 1, 1, 1, 1, true, repeat('c', 64))$$, :'a'), '42501', null, 'an owner cannot finalize a preview');
select throws_ok($$select public.publish_outfit('10000000-0000-0000-0000-000000000001', 1, gen_random_uuid())$$, 'P0001', 'conflict', 'publishing without a prepared preview is refused');

-- ---- reserve
select tests.as_postgres();
select throws_ok(format($$select public.reserve_preview(%L, gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 7, 1, 2000, 500)$$, :'a'), 'P0001', 'stale', 'a preview for a revision the draft is not at is refused');
select throws_ok(format($$select public.reserve_preview(%L, gen_random_uuid(), gen_random_uuid(), 1, 1, 2000, 500)$$, :'a'), 'P0001', 'not_found', 'and for an unknown outfit');
select throws_ok(format($$select public.reserve_preview(%L, gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 1, 1, 600000, 500)$$, :'a'), 'P0001', 'invalid_image', 'oversize bytes are refused');
select throws_ok(format($$select public.reserve_preview(%L, gen_random_uuid(), '10000000-0000-0000-0000-000000000001', 1, 2, 2000, 500)$$, :'a'), 'P0001', 'renderer_outdated', 'a preview from another renderer version is refused');
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', :'rev1'::int, 1, 2000, 500) as res \gset
select is((select reserved_bytes - :'rb0'::bigint from public.usage where user_id = :'a'::uuid), 2500::bigint, 'a reservation holds the bytes');
select is((select item_count from public.usage where user_id = :'a'::uuid), :'ic0'::int, 'but no item slot');
select is((select reserved_items from public.usage where user_id = :'a'::uuid), 0, 'not even a reserved one');
select is((select preview_assets from public.reservations where operation_key = '50000000-0000-0000-0000-000000000001'),
  array['40000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002']::uuid[], 'the preview records the garment images in stacking order');
select is((public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', :'rev1'::int, 1, 2000, 500)).id,
  (select id from public.reservations where operation_key = '50000000-0000-0000-0000-000000000001'), 'a replay returns the same reservation');
select is((select reserved_bytes - :'rb0'::bigint from public.usage where user_id = :'a'::uuid), 2500::bigint, 'and never charges twice');
select throws_ok(format($$select public.reserve_preview(%L, '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 2, 1, 2000, 500)$$, :'a'), 'P0001', 'operation_conflict', 'an operation key cannot be reused for another revision');

-- ---- finalize
select throws_ok(format($$select public.finalize_preview(%L, '50000000-0000-0000-0000-000000000001', 2000, 499, 100, 100, 50, 50, true, repeat('c', 64))$$, :'a'), 'P0001', 'size_mismatch', 'finalizing with other sizes than reserved is refused');
select public.reserve_upload(:'a', '50000000-0000-0000-0000-000000000099', 1000, 100);
select throws_ok(format($$select public.finalize_preview(%L, '50000000-0000-0000-0000-000000000099', 1000, 100, 1, 1, 1, 1, true, repeat('c', 64))$$, :'a'), 'P0001', 'invalid_state', 'an item reservation cannot be finalized as a preview');
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000001', 2000, 500, 100, 120, 50, 60, true, repeat('c', 64));
select is((select kind from public.image_assets where id = (select id from public.reservations where operation_key = '50000000-0000-0000-0000-000000000001')), 'preview', 'the preview is stored as a preview asset');
select is((select stored_bytes - :'sb0'::bigint from public.usage where user_id = :'a'::uuid), 2500::bigint, 'the owner is charged for it');
select is((select item_count from public.usage where user_id = :'a'::uuid), :'ic0'::int, 'it is not an item');
select is((select stored_bytes - :'gsb0'::bigint from public.global_capacity), 2500::bigint, 'and the shared ceiling counts it');
select is((select stored_items - :'gsi0'::bigint from public.global_capacity), 0::bigint, 'without an item');
select is((public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000001', 2000, 500, 100, 120, 50, 60, true, repeat('c', 64))->>'replayed')::boolean, true, 'finalizing again is a replay');
select is((select stored_bytes - :'sb0'::bigint from public.usage where user_id = :'a'::uuid), 2500::bigint, 'that never charges twice');
select id as prev1 from public.reservations where operation_key = '50000000-0000-0000-0000-000000000001' \gset

-- ---- publish: requirements
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.publish_outfit('10000000-0000-0000-0000-000000000001', %s, '50000000-0000-0000-0000-000000000001')$$, :'rev1'), 'P0001', 'name_required', 'an unnamed outfit is not published');
select is((select count(*)::int from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published'), 0, 'and nothing was promoted');
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), :'rev1'::int, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'Look')) as rev2 \gset
select throws_ok(format($$select public.publish_outfit('10000000-0000-0000-0000-000000000001', %s, '50000000-0000-0000-0000-000000000001')$$, :'rev2'), 'P0001', 'conflict', 'a preview prepared for an earlier revision is refused');
select throws_ok(format($$select public.publish_outfit('10000000-0000-0000-0000-000000000001', %s, '50000000-0000-0000-0000-000000000001')$$, :'rev1'), 'P0001', 'stale', 'and so is publishing from an old revision');

-- ---- publish: a garment image changed after the preview was prepared
select tests.as_postgres();
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', :'rev2'::int, 1, 2000, 500);
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000002', 2000, 500, 100, 120, 50, 60, true, repeat('d', 64));
update public.clothing_items set image_id = '40000000-0000-0000-0000-000000000003' where id = '00000000-0000-0000-0000-000000000002';
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.publish_outfit('10000000-0000-0000-0000-000000000001', %s, '50000000-0000-0000-0000-000000000002')$$, :'rev2'), 'P0001', 'conflict', 'publishing fails when a garment image was replaced since the preview');
select is((select outfit_count from public.usage where user_id = :'a'::uuid), 0, 'and the published count did not move');
select is((select count(*)::int from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'draft'), 1, 'the draft is still a draft');

-- ---- publish: success
select tests.as_postgres();
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', :'rev2'::int, 1, 2000, 500);
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000003', 2000, 500, 100, 120, 50, 60, true, repeat('e', 64));
select id as prev3 from public.reservations where operation_key = '50000000-0000-0000-0000-000000000003' \gset
-- the renderer version moved on between preparing and publishing: that preview is no longer acceptable
update public.reservations set renderer_version = 0 where operation_key = '50000000-0000-0000-0000-000000000003';
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.publish_outfit('10000000-0000-0000-0000-000000000001', %s, '50000000-0000-0000-0000-000000000003')$$, :'rev2'), 'P0001', 'conflict', 'a preview from an outdated renderer is not published');
select is((select outfit_count from public.usage where user_id = :'a'::uuid), 0, 'and nothing was counted');
select tests.as_postgres();
update public.reservations set renderer_version = 1 where operation_key = '50000000-0000-0000-0000-000000000003';
select tests.as_user(:'a'::uuid);
select public.publish_outfit('10000000-0000-0000-0000-000000000001', :'rev2'::int, '50000000-0000-0000-0000-000000000003') as rev3 \gset
select is(:'rev3'::int, :'rev2'::int + 1, 'publishing bumps the revision');
select is((select outfit_count from public.usage where user_id = :'a'::uuid), 1, 'and counts the outfit once');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'draft', 'null'::jsonb, 'the draft became the publication');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->'meta'->>'title', 'Look', 'with its title');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->>'previewKey', :'a' || '/' || :'prev3' || '/main.webp', 'and its preview');
select is((public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->>'previewStale')::boolean, false, 'which is current');
select tests.as_postgres();
update public.outfit_versions set preview_renderer = 0 where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published';
select tests.as_user(:'a'::uuid);
select is((select preview_stale from public.list_outfits('published')), true, 'a preview from an older renderer version is outdated');
select tests.as_postgres();
update public.outfit_versions set preview_renderer = 1 where outfit = '10000000-0000-0000-0000-000000000001' and kind = 'published';
select tests.as_user(:'a'::uuid);
select is((select preview_thumb_key from public.list_outfits('published')), :'a' || '/' || :'prev3' || '/thumb.webp', 'the grid shows the preview');
select is((select count(*)::int from public.list_outfits('drafts')), 0, 'and nothing is left under drafts');
select is(public.publish_outfit('10000000-0000-0000-0000-000000000001', :'rev2'::int, '50000000-0000-0000-0000-000000000003'), :'rev3'::int, 'a retried publication reports the same revision');
select is((select outfit_count from public.usage where user_id = :'a'::uuid), 1, 'and does not count twice');

-- ---- editing leaves the publication alone until republished
select (public.get_outfit('10000000-0000-0000-0000-000000000001')->'published')::text as pub_before \gset
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), :'rev3'::int, pg_temp.doc(array['00000000-0000-0000-0000-000000000001']::uuid[], 'Look v2')) as rev4 \gset
select is((public.get_outfit('10000000-0000-0000-0000-000000000001')->'published')::text, :'pub_before', 'a draft after publication leaves it byte-identical');
select is((select title from public.list_outfits('published')), 'Look', 'and the grid still shows the publication');
select tests.as_postgres();
update public.clothing_items set image_id = '40000000-0000-0000-0000-000000000004' where id = '00000000-0000-0000-0000-000000000001';
select tests.as_user(:'a'::uuid);
select is((select preview_stale from public.list_outfits('published')), true, 'a replaced garment image marks the preview outdated');

-- ---- republish retires the old preview
select tests.as_postgres();
update public.clothing_items set image_id = '40000000-0000-0000-0000-000000000001' where id = '00000000-0000-0000-0000-000000000001';
select stored_bytes as sb_before from public.usage where user_id = :'a'::uuid \gset
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', :'rev4'::int, 1, 3000, 700);
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000004', 3000, 700, 100, 120, 50, 60, true, repeat('f', 64));
select tests.as_user(:'a'::uuid);
select public.publish_outfit('10000000-0000-0000-0000-000000000001', :'rev4'::int, '50000000-0000-0000-0000-000000000004') as rev5 \gset
select tests.as_postgres();
select is((select state from public.image_assets where id = :'prev3'), 'pending_delete', 'the replaced preview waits for deletion');
select is((select stored_bytes - :'sb_before'::bigint from public.usage where user_id = :'a'::uuid), 1200::bigint, 'the owner pays for the new preview and no longer the old one');
select is((select outfit_count from public.usage where user_id = :'a'::uuid), 1, 'republishing does not add an outfit');
select is((select count(*)::int from public.claim_pending_assets() where id = :'prev3'), 1, 'the asset cleanup picks it up');

-- ---- an abandoned preview is retired later
select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), :'rev5'::int, pg_temp.doc(array['00000000-0000-0000-0000-000000000001']::uuid[], 'Look v3')) as rev5b \gset
select tests.as_postgres();
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', :'rev5b'::int, 1, 1000, 100);
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000005', 1000, 100, 100, 120, 50, 60, true, repeat('1', 64));
update public.image_assets set created_at = now() - interval '2 hours' where id = (select id from public.reservations where operation_key = '50000000-0000-0000-0000-000000000005');
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', :'rev5b'::int, 1, 1000, 100);
select is((select state from public.image_assets where id = (select id from public.reservations where operation_key = '50000000-0000-0000-0000-000000000005')), 'pending_delete', 'a preview nobody published is retired after an hour');

-- the scheduled cleanup retires abandoned previews of owners who never come back
select tests.as_postgres();
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001', :'rev5b'::int, 1, 1000, 100);
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000007', 1000, 100, 100, 120, 50, 60, true, repeat('2', 64));
update public.image_assets set created_at = now() - interval '2 hours' where id = (select id from public.reservations where operation_key = '50000000-0000-0000-0000-000000000007');
select is((select count(*)::int from public.claim_pending_assets() where id = (select id from public.reservations where operation_key = '50000000-0000-0000-0000-000000000007')), 1, 'the asset cleanup retires and claims an abandoned preview without its owner returning');
select is((select stored_bytes - :'sb0'::bigint from public.usage where user_id = :'a'::uuid), (select coalesce(sum(main_bytes + thumb_bytes), 0)::bigint from public.image_assets where owner = :'a'::uuid and state = 'active' and kind = 'preview'), 'and the owner is charged only for previews that are still active');

-- ---- other members and deletion
select tests.as_user(:'b'::uuid);
select throws_ok($$select public.publish_outfit('10000000-0000-0000-0000-000000000001', 1, gen_random_uuid())$$, 'P0001', 'not_found', 'another member cannot publish it');
select tests.as_user(:'a'::uuid);
select public.get_outfit('10000000-0000-0000-0000-000000000001')->>'revision' as rev6 \gset
select public.delete_outfit('10000000-0000-0000-0000-000000000001', :'rev6'::int);
select tests.as_postgres();
select is((select outfit_count from public.usage where user_id = :'a'::uuid), 0, 'deleting a published outfit lowers the count');
select is((select state from public.image_assets where id = (select id from public.reservations where operation_key = '50000000-0000-0000-0000-000000000004')), 'pending_delete', 'and retires its published preview');

select * from finish();
rollback;
