begin;
select plan(46);

select tests.create_user('rp-a@example.test') as a \gset
select tests.create_user('rp-b@example.test') as b \gset
insert into public.allowlist (email_normalized) values ('rp-a@example.test'), ('rp-b@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();
update public.user_quotas set max_items = 5, max_bytes = 100000 where user_id in (:'a'::uuid, :'b'::uuid);
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
select id as catb from public.categories where owner = :'b'::uuid and seed_key = 'tops' \gset

-- fixture: one real upload each (45000 bytes), through the phase 5 functions
set local role service_role;
select id as r0 from public.reserve_upload(:'a'::uuid, '00000000-0000-0000-0000-0000000000a0', 40000, 5000) \gset
select (public.finalize_upload(:'a'::uuid, '00000000-0000-0000-0000-0000000000a0', 40000, 5000, 800, 600, 256, 192, true, repeat('a', 64), repeat('b', 64), :'cat'::uuid, null, 'Shirt')->>'item_id') as item \gset
select id as rb from public.reserve_upload(:'b'::uuid, '00000000-0000-0000-0000-0000000000b0', 1000, 100) \gset
select (public.finalize_upload(:'b'::uuid, '00000000-0000-0000-0000-0000000000b0', 1000, 100, 8, 6, 8, 6, false, repeat('c', 64), repeat('d', 64), :'catb'::uuid, null, 'Other')->>'item_id') as item_b \gset
reset role;
select image_id as old_asset from public.clothing_items where id = :'item'::uuid \gset
select revision as rev0 from public.clothing_items where id = :'item'::uuid \gset
select stored_bytes as g_sb0 from public.global_capacity \gset

-- ---- service-only
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.reserve_replacement(%L, gen_random_uuid(), %L, 1000, 100)$$, :'a', :'item'), '42501', null, 'an owner cannot reserve a replacement');
select throws_ok($$select public.finalize_replacement(auth.uid(), gen_random_uuid(), 1, 1, 1, 1, 1, 1, false, repeat('a', 64), repeat('b', 64))$$, '42501', null, 'an owner cannot finalize a replacement');
select throws_ok($$select * from public.claim_pending_assets()$$, '42501', null, 'an owner cannot claim assets');
select throws_ok($$select public.release_asset(gen_random_uuid())$$, '42501', null, 'an owner cannot release assets');
select tests.as_postgres();

-- ---- a smaller replacement: item id kept, personal charge drops, physical charge held until deletion is confirmed
set local role service_role;
select id as r1 from public.reserve_replacement(:'a'::uuid, '00000000-0000-0000-0000-0000000000a1', :'item'::uuid, 30000, 3000) \gset
reset role;
select is((select reserved_items from public.usage where user_id = :'a'::uuid), 0, 'a replacement reserves no item');
select is((select reserved_bytes from public.usage where user_id = :'a'::uuid), 33000::bigint, 'the whole new size is staged');
select is((select personal_bytes from public.reservations where id = :'r1'::uuid), -12000::bigint, 'the personal charge is new minus old (negative)');
select is((select replaces_asset_id from public.reservations where id = :'r1'::uuid), :'old_asset'::uuid, 'the current asset is recorded');
set local role service_role;
select is((select id from public.reserve_replacement(:'a'::uuid, '00000000-0000-0000-0000-0000000000a1', :'item'::uuid, 30000, 3000)), :'r1'::uuid, 'a replayed reservation returns the same one');
select throws_ok(format($$select public.reserve_replacement(%L, '00000000-0000-0000-0000-0000000000a1', %L, 30000, 3000)$$, :'a', :'item_b'), 'P0001', 'operation_conflict', 'the same key for another item is refused');
select ok((public.finalize_replacement(:'a'::uuid, '00000000-0000-0000-0000-0000000000a1', 30000, 3000, 700, 500, 256, 183, false, repeat('e', 64), repeat('f', 64))->>'item_id')::uuid = :'item'::uuid, 'finalize returns the same item id');
reset role;
select is((select count(*)::int from public.clothing_items where owner = :'a'::uuid), 1, 'no second item was created');
select is((select image_id from public.clothing_items where id = :'item'::uuid), :'r1'::uuid, 'the item points at the new asset');
select is((select name from public.clothing_items where id = :'item'::uuid), 'Shirt', 'item fields are unchanged');
select is((select revision from public.clothing_items where id = :'item'::uuid), :rev0 + 1, 'the swap bumps the revision once');
select is((select state from public.image_assets where id = :'old_asset'::uuid), 'pending_delete', 'the old asset awaits deletion');
select is((select item_count from public.usage where user_id = :'a'::uuid), 1, 'item count is unchanged');
select is((select stored_bytes from public.usage where user_id = :'a'::uuid), 33000::bigint, 'personal bytes dropped by the difference');
select is((select reserved_bytes from public.usage where user_id = :'a'::uuid), 0::bigint, 'staging is released');
select is((select stored_bytes - :g_sb0 from public.global_capacity), 33000::bigint, 'global bytes hold both versions until deletion is confirmed');
set local role service_role;
select ok((public.finalize_replacement(:'a'::uuid, '00000000-0000-0000-0000-0000000000a1', 30000, 3000, 700, 500, 256, 183, false, repeat('e', 64), repeat('f', 64))->>'replayed')::boolean, 'a replayed finalize is a no-op');
reset role;
select is((select stored_bytes from public.usage where user_id = :'a'::uuid), 33000::bigint, 'replay charged nothing again');

-- ---- old asset cleanup
-- Other owners' leftovers (previews retired by other runs) are leased out of the way: claims are global.
update public.image_assets set delete_lease_until = now() + interval '1 hour' where state = 'pending_delete' and owner <> :'a'::uuid;
set local role service_role;
select is((select count(*)::int from public.claim_pending_assets()), 1, 'the old asset is claimed');
select is((select count(*)::int from public.claim_pending_assets()), 0, 'a leased asset is not claimed twice');
select public.release_asset(:'old_asset'::uuid);
select public.release_asset(:'old_asset'::uuid); -- idempotent
reset role;
select is((select stored_bytes - :g_sb0 from public.global_capacity), -12000::bigint, 'global bytes drop only after confirmed deletion');
select is((select count(*)::int from public.image_assets where id = :'old_asset'::uuid), 0, 'the old asset row is gone');
set local role service_role;
select throws_ok(format($$select public.release_asset(%L)$$, :'r1'), 'P0001', 'invalid_state', 'a live asset cannot be released');
reset role;

-- ---- reduced limits: over the byte limit, shrinking succeeds and growing fails
update public.user_quotas set max_bytes = 20000 where user_id = :'a'::uuid; -- stored is 33000
set local role service_role;
select lives_ok(format($$select public.reserve_replacement(%L, '00000000-0000-0000-0000-0000000000a2', %L, 10000, 1000)$$, :'a', :'item'), 'a smaller replacement succeeds while over the limit');
select throws_ok(format($$select public.reserve_replacement(%L, '00000000-0000-0000-0000-0000000000a3', %L, 30000, 4000)$$, :'a', :'item'), 'P0001', 'byte_limit', 'a larger replacement is refused over the limit');
reset role;
select is((select count(*)::int from public.reservations where operation_key = '00000000-0000-0000-0000-0000000000a3'), 0, 'the refused one left no reservation');

-- ---- the global ceiling applies to the full new size even when the personal charge shrinks
update public.user_quotas set max_bytes = 100000 where user_id = :'a'::uuid;
select reserved_bytes as g_rb, stored_bytes as g_sb from public.global_capacity \gset
update public.global_capacity set max_bytes = :g_sb + :g_rb + 500;
set local role service_role;
select throws_ok(format($$select public.reserve_replacement(%L, '00000000-0000-0000-0000-0000000000a4', %L, 20000, 1000)$$, :'a', :'item'), 'P0001', 'global_limit', 'a full global ceiling refuses even a smaller replacement');
reset role;
update public.global_capacity set max_bytes = 100000000000;

-- ---- a concurrent winner: the second finalize conflicts and changes nothing
update public.user_quotas set max_bytes = 100000 where user_id = :'a'::uuid;
-- the shrink reserved above (a2) is still open; finalize it first, as the "winner"
set local role service_role;
select id as r5 from public.reserve_replacement(:'a'::uuid, '00000000-0000-0000-0000-0000000000a5', :'item'::uuid, 12000, 1000) \gset
select public.finalize_replacement(:'a'::uuid, '00000000-0000-0000-0000-0000000000a2', 10000, 1000, 600, 400, 256, 170, false, repeat('1', 64), repeat('2', 64));
reset role;
select image_id as won from public.clothing_items where id = :'item'::uuid \gset
select revision as rev_won from public.clothing_items where id = :'item'::uuid \gset
set local role service_role;
select throws_ok(format($$select public.finalize_replacement(%L, '00000000-0000-0000-0000-0000000000a5', 12000, 1000, 600, 400, 256, 170, false, repeat('3', 64), repeat('4', 64))$$, :'a'), 'P0001', 'conflict', 'the loser of a race conflicts');
reset role;
select is((select image_id from public.clothing_items where id = :'item'::uuid), :'won'::uuid, 'the loser changed nothing on the item');
select is((select revision from public.clothing_items where id = :'item'::uuid), :rev_won, 'and did not bump the revision');
select is((select state from public.reservations where id = :'r5'::uuid), 'reserved', 'the loser stays reserved until expiry cleanup frees it');
-- abandoned replacement reservations are released by the existing cleanup
update public.reservations set expires_at = now() - interval '1 minute' where id = :'r5'::uuid;
set local role service_role;
update public.reservations set state = 'released' where id <> :'r5'::uuid and state in ('reserved', 'cleaning') and expires_at < now() and owner <> :'a'::uuid;
select is((select count(*)::int from public.claim_expired_reservations() where id = :'r5'::uuid), 1, 'cleanup claims an abandoned replacement');
select public.release_reservation(:'r5'::uuid);
reset role;
select is((select reserved_bytes from public.usage where user_id = :'a'::uuid), 0::bigint, 'its staging charge is freed after confirmed cleanup');

-- ---- a replacement reservation can never be used as a new upload (item-limit and charge bypass)
set local role service_role;
select id as r6 from public.reserve_replacement(:'a'::uuid, '00000000-0000-0000-0000-0000000000a6', :'item'::uuid, 12000, 1000) \gset
reset role;
select item_count as ic6, stored_bytes as sb6 from public.usage where user_id = :'a'::uuid \gset
set local role service_role;
select throws_ok(format($$select public.reserve_upload(%L, '00000000-0000-0000-0000-0000000000a6', 12000, 1000)$$, :'a'), 'P0001', 'operation_conflict', 'a replacement key cannot be replayed as a new upload');
select throws_ok(format($$select public.finalize_upload(%L, '00000000-0000-0000-0000-0000000000a6', 12000, 1000, 600, 400, 256, 170, false, repeat('5', 64), repeat('6', 64), %L, null, 'Sneaky')$$, :'a', :'cat'), 'P0001', 'invalid_state', 'nor committed as a new item');
reset role;
select is((select count(*)::int from public.clothing_items where owner = :'a'::uuid), 1, 'no item was created by the bypass attempt');
select is((select item_count from public.usage where user_id = :'a'::uuid), :ic6, 'item count unchanged');
select is((select stored_bytes from public.usage where user_id = :'a'::uuid), :sb6::bigint, 'stored bytes unchanged');

-- ---- isolation
set local role service_role;
select throws_ok(format($$select public.reserve_replacement(%L, gen_random_uuid(), %L, 1000, 100)$$, :'b', :'item'), 'P0001', 'not_found', 'another owner cannot replace this item');
select throws_ok(format($$select public.reserve_replacement(%L, gen_random_uuid(), gen_random_uuid(), 1000, 100)$$, :'a'), 'P0001', 'not_found', 'an unknown item is not found');
select throws_ok(format($$select public.reserve_replacement(%L, gen_random_uuid(), %L, 600000, 100)$$, :'a', :'item'), 'P0001', 'invalid_image', 'oversize bytes are refused');
reset role;
select is((select count(*)::int from public.clothing_items where owner = :'b'::uuid and id = :'item_b'::uuid and image_id = :'rb'::uuid), 1, 'the other owner''s item is untouched');

select * from finish();
rollback;
