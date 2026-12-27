begin;
select plan(73);

select tests.create_user('im-a@example.test') as a \gset
select tests.create_user('im-b@example.test') as b \gset
select tests.create_user('im-c@example.test') as c \gset
insert into public.allowlist (email_normalized) values ('im-a@example.test'), ('im-b@example.test'), ('im-c@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();
update public.user_quotas set max_items = 2, max_bytes = 100000 where user_id in (:'a'::uuid, :'b'::uuid);
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
select id as catb from public.categories where owner = :'b'::uuid and seed_key = 'tops' \gset
select id as sub from public.subcategories where owner = :'a'::uuid and seed_key = 'shirts' \gset
select reserved_items as g_ri, reserved_bytes as g_rb, stored_items as g_si, stored_bytes as g_sb from public.global_capacity \gset

-- ---- the functions are service-only
select tests.as_user(:'a'::uuid);
select throws_ok($$select public.reserve_upload(auth.uid(), gen_random_uuid(), 1000, 100)$$, '42501', null, 'an owner cannot call reserve_upload');
select throws_ok($$select public.finalize_upload(auth.uid(), gen_random_uuid(), 1, 1, 1, 1, 1, 1, false, repeat('a', 64), repeat('b', 64), gen_random_uuid(), null, 'x')$$, '42501', null, 'an owner cannot call finalize_upload');
select throws_ok($$select * from public.claim_expired_reservations()$$, '42501', null, 'an owner cannot claim reservations');
select throws_ok($$select public.release_reservation(gen_random_uuid())$$, '42501', null, 'an owner cannot release reservations');
select tests.as_anon();
select throws_ok($$select public.reserve_upload(gen_random_uuid(), gen_random_uuid(), 1000, 100)$$, '42501', null, 'anonymous cannot call reserve_upload');
select tests.as_postgres();

-- ---- fail closed: a membership without counters or quotas is refused, never waved through
select tests.create_user('im-d@example.test') as d \gset
insert into public.memberships (user_id, role, status, source) values (:'d'::uuid, 'user', 'active', 'allowlist'); -- as trusted SQL would, bypassing activate()
select is((select count(*)::int from public.usage where user_id = :'d'::uuid), 0, 'fixture: membership inserted directly has no usage row');
set local role service_role;
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 1000, 100)$$, :'d'), '42501', null, 'reserve refuses a member with no usage row');
reset role;
insert into public.usage (user_id) values (:'d'::uuid);
set local role service_role;
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 1000, 100)$$, :'d'), '42501', null, 'reserve refuses a member with no quota row');
reset role;
delete from public.usage where user_id = :'d'::uuid;

-- ---- reserve
set local role service_role;
select id as r1, operation_key as op1 from public.reserve_upload(:'a'::uuid, '00000000-0000-0000-0000-0000000000a1', 40000, 5000) \gset
reset role;
select is((select reserved_items from public.usage where user_id = :'a'::uuid), 1, 'owner reserved item counted');
select is((select reserved_bytes from public.usage where user_id = :'a'::uuid), 45000::bigint, 'owner reserved bytes counted');
select is((select reserved_items - :g_ri from public.global_capacity), 1, 'global reserved item counted');
select is((select reserved_bytes - :g_rb from public.global_capacity), 45000::bigint, 'global reserved bytes counted');
select is((select main_key from public.reservations where id = :'r1'::uuid), :'a' || '/' || :'r1' || '/main.webp', 'main key is owner-prefixed and derived from the reservation');
select is((select thumb_key from public.reservations where id = :'r1'::uuid), :'a' || '/' || :'r1' || '/thumb.webp', 'thumbnail key is owner-prefixed');
select ok((select expires_at > now() from public.reservations where id = :'r1'::uuid), 'reservation expires in the future');

-- replay never double charges
set local role service_role;
select is((select id from public.reserve_upload(:'a'::uuid, '00000000-0000-0000-0000-0000000000a1', 40000, 5000)), :'r1'::uuid, 'replay returns the same reservation');
reset role;
select is((select reserved_bytes from public.usage where user_id = :'a'::uuid), 45000::bigint, 'replay did not charge twice');
select is((select count(*)::int from public.reservations where owner = :'a'::uuid), 1, 'replay created no second row');

-- refusals write nothing
set local role service_role;
select throws_ok($$select public.reserve_upload('00000000-0000-0000-0000-00000000dead', gen_random_uuid(), 1000, 100)$$, '42501', null, 'unknown identity is forbidden');
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 1000, 100)$$, :'c'), '42501', null, 'non-member is forbidden');
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 0, 100)$$, :'a'), 'P0001', 'invalid_image', 'zero-byte main is invalid');
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 512001, 100)$$, :'a'), 'P0001', 'invalid_image', 'oversized main is invalid');
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 1000, 102401)$$, :'a'), 'P0001', 'invalid_image', 'oversized thumbnail is invalid');
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 90000, 5000)$$, :'a'), 'P0001', 'byte_limit', 'byte limit counts active reservations');
reset role;
select is((select count(*)::int from public.reservations where owner = :'a'::uuid), 1, 'refused requests left no reservation');
select is((select reserved_bytes from public.usage where user_id = :'a'::uuid), 45000::bigint, 'refused requests changed no counter');

-- item limit counts reservations: the second slot is taken, the third is refused
set local role service_role;
select id as r2 from public.reserve_upload(:'a'::uuid, '00000000-0000-0000-0000-0000000000a2', 1000, 100) \gset
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 1000, 100)$$, :'a'), 'P0001', 'item_limit', 'item limit counts active reservations');
reset role;

-- ---- global ceiling
update public.global_capacity set max_bytes = stored_bytes + reserved_bytes + 500;
set local role service_role;
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 400, 200)$$, :'b'), 'P0001', 'global_limit', 'global byte ceiling refuses before any write');
select lives_ok(format($$select public.reserve_upload(%L, '00000000-0000-0000-0000-0000000000b1', 300, 100)$$, :'b'), 'a request under the ceiling succeeds');
reset role;
update public.global_capacity set max_bytes = 838860800;
update public.global_capacity set max_items = stored_items + reserved_items;
set local role service_role;
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 100, 100)$$, :'b'), 'P0001', 'global_limit', 'global item ceiling refuses');
reset role;
update public.global_capacity set max_items = 4000;

-- ---- finalize
set local role service_role;
select throws_ok(format($$select public.finalize_upload(%L, '00000000-0000-0000-0000-0000000000a1', 39999, 5000, 800, 600, 256, 192, true, repeat('a', 64), repeat('b', 64), %L, null, 'x')$$, :'a', :'cat'), 'P0001', 'size_mismatch', 'verified sizes must equal the reservation');
select throws_ok(format($$select public.finalize_upload(%L, '00000000-0000-0000-0000-0000000000a1', 40000, 5000, 800, 600, 256, 192, true, repeat('a', 64), repeat('b', 64), %L, null, 'x')$$, :'a', :'catb'), '23503', null, 'a foreign category is rejected');
select throws_ok(format($$select public.finalize_upload(%L, '00000000-0000-0000-0000-0000000000a1', 40000, 5000, 800, 600, 256, 192, true, repeat('a', 64), repeat('b', 64), %L, %L, 'x')$$, :'b', :'cat', :'sub'), 'P0001', 'not_found', 'another owner cannot finalize this reservation');
select (public.finalize_upload(:'a'::uuid, '00000000-0000-0000-0000-0000000000a1', 40000, 5000, 800, 600, 256, 192, true, repeat('a', 64), repeat('b', 64), :'cat'::uuid, :'sub'::uuid, '  Linen shirt ')->>'item_id')::uuid as item \gset
reset role;
select is((select state from public.reservations where id = :'r1'::uuid), 'committed', 'reservation committed');
select is((select reserved_items from public.usage where user_id = :'a'::uuid), 1, 'reserved item moved to stored (one reservation left)');
select is((select item_count from public.usage where user_id = :'a'::uuid), 1, 'owner item count incremented');
select is((select stored_bytes from public.usage where user_id = :'a'::uuid), 45000::bigint, 'owner stored bytes charged once');
select is((select reserved_bytes from public.usage where user_id = :'a'::uuid), 1100::bigint, 'only the second reservation remains reserved');
select is((select stored_bytes - :g_sb from public.global_capacity), 45000::bigint, 'global stored bytes charged');
select is((select name from public.clothing_items where id = :'item'::uuid), 'Linen shirt', 'item name is trimmed');
select is((select image_id from public.clothing_items where id = :'item'::uuid), :'r1'::uuid, 'item references its asset');
select ok((select has_alpha and source_hash = repeat('a', 64) from public.image_assets where id = :'r1'::uuid), 'asset records alpha and source hash');
set local role service_role;
select is((public.finalize_upload(:'a'::uuid, '00000000-0000-0000-0000-0000000000a1', 40000, 5000, 800, 600, 256, 192, true, repeat('a', 64), repeat('b', 64), :'cat'::uuid, :'sub'::uuid, 'x')->>'replayed')::boolean, true, 'finalize replay reports the existing result');
reset role;
select is((select count(*)::int from public.clothing_items where owner = :'a'::uuid and image_id = :'r1'::uuid), 1, 'replay created no second item');
select is((select item_count from public.usage where user_id = :'a'::uuid), 1, 'replay did not recount');

-- ---- expiry, claim, release
-- The local database may hold other owners' abandoned reservations from e2e or integration runs; set them aside (rolled back with this test) so the claim counts below are about this test's data only.
update public.reservations set state = 'released' where owner <> :'a'::uuid and state in ('reserved', 'cleaning');
update public.reservations set expires_at = now() - interval '1 minute' where id = :'r2'::uuid;
set local role service_role;
select throws_ok(format($$select public.finalize_upload(%L, '00000000-0000-0000-0000-0000000000a2', 1000, 100, 8, 6, 4, 3, false, repeat('a', 64), repeat('b', 64), %L, null, null)$$, :'a', :'cat'), 'P0001', 'reservation_expired', 'an expired reservation cannot commit');
select is((select count(*)::int from public.claim_expired_reservations()), 1, 'cleanup claims the expired reservation');
select is((select count(*)::int from public.claim_expired_reservations()), 0, 'a leased claim is not handed out twice');
reset role;
select is((select state from public.reservations where id = :'r2'::uuid), 'cleaning', 'claimed reservation is cleaning');
select is((select reserved_bytes from public.usage where user_id = :'a'::uuid), 1100::bigint, 'capacity stays charged until deletion is confirmed');
set local role service_role;
select throws_ok(format($$select public.release_reservation(%L)$$, :'r1'), 'P0001', 'invalid_state', 'a committed reservation cannot be released');
select lives_ok(format($$select public.release_reservation(%L)$$, :'r2'), 'release after confirmed deletion');
select lives_ok(format($$select public.release_reservation(%L)$$, :'r2'), 'release is idempotent');
reset role;
select is((select reserved_bytes from public.usage where user_id = :'a'::uuid), 0::bigint, 'owner bytes freed');
select is((select reserved_items from public.usage where user_id = :'a'::uuid), 0, 'owner slot freed');
select is((select reserved_bytes - :g_rb from public.global_capacity), 400::bigint, 'global reserved falls back to user b''s reservation only');
update public.reservations set lease_until = now() - interval '1 second' where id = :'r2'::uuid and state = 'cleaning'; -- no-op: released
set local role service_role;
select lives_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 1000, 100)$$, :'a'), 'a retry succeeds after the abandoned slot is released');
reset role;

-- ---- reduced limits keep content and block growth
update public.user_quotas set max_bytes = 10, max_items = 0 where user_id = :'a'::uuid;
set local role service_role;
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 1000, 100)$$, :'a'), 'P0001', 'item_limit', 'growth is blocked after the quota is reduced');
reset role;
select is((select count(*)::int from public.clothing_items where id = :'item'::uuid), 1, 'existing content is preserved');
select is((select count(*)::int from public.image_assets where id = :'r1'::uuid), 1, 'existing asset is preserved');

-- ---- isolation
select tests.as_user(:'a'::uuid);
select is((select count(*)::int from public.image_assets), 1, 'owner reads own asset');
select throws_ok($$select * from public.reservations$$, '42501', null, 'owner cannot read reservations');
select throws_ok($$select * from public.global_capacity$$, '42501', null, 'owner cannot read global capacity');
select throws_ok($$insert into public.image_assets (id, owner) values (gen_random_uuid(), auth.uid())$$, '42501', null, 'owner cannot write assets');
select tests.as_user(:'b'::uuid);
select is((select count(*)::int from public.image_assets), 0, 'another member sees no foreign asset');
select tests.as_anon();
select throws_ok($$select * from public.image_assets$$, '42501', null, 'anonymous cannot read assets');
select tests.as_postgres();

-- ---- storage: private bucket, WebP only, no client writes, owner-prefix reads
select is((select public from storage.buckets where id = 'wardrobe'), false, 'bucket is private');
select is((select allowed_mime_types from storage.buckets where id = 'wardrobe'), array['image/webp'], 'bucket accepts WebP only');
select is((select file_size_limit from storage.buckets where id = 'wardrobe'), 512000::bigint, 'bucket caps object size at 500 KiB');
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('wardrobe', :'a' || '/x/main.webp', :'a', '{"size":1,"mimetype":"image/webp"}');
select tests.as_user(:'a'::uuid);
select is((select count(*)::int from storage.objects where bucket_id = 'wardrobe'), 1, 'owner can read own object');
select throws_ok(format($$insert into storage.objects (bucket_id, name, owner_id) values ('wardrobe', %L, %L)$$, :'a' || '/y/main.webp', :'a'), '42501', null, 'owner cannot write objects directly');
select tests.as_user(:'b'::uuid);
select is((select count(*)::int from storage.objects where bucket_id = 'wardrobe'), 0, 'another member cannot read the object');
select tests.as_postgres();
update public.memberships set status = 'suspended' where user_id = :'a'::uuid;
select tests.as_user(:'a'::uuid);
select is((select count(*)::int from storage.objects where bucket_id = 'wardrobe'), 0, 'a suspended owner cannot read objects');
select tests.as_postgres();

select * from finish();
rollback;
