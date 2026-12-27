begin;
select plan(33);

select tests.create_user('da-root@example.test') as root \gset
select tests.create_user('da-member@example.test') as member \gset
select tests.create_user('da-other@example.test') as other \gset
select tests.create_user('da-admin2@example.test') as admin2 \gset
insert into public.allowlist (email_normalized, initial_role) values
  ('da-root@example.test', 'admin'), ('da-member@example.test', 'user'), ('da-other@example.test', 'user'), ('da-admin2@example.test', 'admin');
select tests.as_user(:'root'::uuid); select public.activate();
select tests.as_user(:'member'::uuid); select public.activate();
select tests.as_user(:'other'::uuid); select public.activate();
select tests.as_postgres();
-- other tests' leftovers are not ours: only our own admin counts here (rolled back at the end)
update public.memberships set role = 'user' where role = 'admin' and user_id <> :'root'::uuid;
update public.memberships set status = 'suspended' where status = 'deleting' and user_id <> :'member'::uuid;
-- another member's garment keeps the books above zero, so a double subtraction cannot hide behind a floor
select id as ocat from public.categories where owner = :'other'::uuid limit 1 \gset
set local role service_role;
select id as ro from public.reserve_upload(:'other'::uuid, '00000000-0000-0000-0000-0000000000e1', 25000, 3000) \gset
select public.finalize_upload(:'other'::uuid, '00000000-0000-0000-0000-0000000000e1', 25000, 3000, 800, 600, 256, 192, true, repeat('c', 64), repeat('d', 64), :'ocat'::uuid, null, 'Other coat');
reset role;
select stored_items as g_si, stored_bytes as g_sb, reserved_items as g_ri, reserved_bytes as g_rb from public.global_capacity \gset

-- the member uploads one garment (committed) and starts a second upload that never finishes (still reserved)
select id as cat from public.categories where owner = :'member'::uuid limit 1 \gset
set local role service_role;
select id as r1 from public.reserve_upload(:'member'::uuid, '00000000-0000-0000-0000-0000000000d1', 40000, 5000) \gset
select public.finalize_upload(:'member'::uuid, '00000000-0000-0000-0000-0000000000d1', 40000, 5000, 800, 600, 256, 192, true, repeat('a', 64), repeat('b', 64), :'cat'::uuid, null, 'Coat');
select id as r2 from public.reserve_upload(:'member'::uuid, '00000000-0000-0000-0000-0000000000d2', 30000, 4000) \gset
reset role;
-- and a published look with a link
insert into public.outfits (id, owner) values ('d1000000-0000-0000-0000-000000000001', :'member');
insert into public.share_links (owner, outfit, token_digest, fields) values (:'member', 'd1000000-0000-0000-0000-000000000001', sha256('da-token'), '{name}');
select is((select stored_items - :g_si from public.global_capacity), 1, 'fixture: the global books carry the member''s garment');
select is((select reserved_items - :g_ri from public.global_capacity), 1, 'fixture: and the unfinished upload');
insert into auth.sessions (id, user_id) values (gen_random_uuid(), :'member'::uuid);
insert into public.audit_events (actor, action, target) values (:'root'::uuid, 'allowlist.added', 'da-member@example.test');
insert into public.invitations (email_normalized, token_digest, issued_by, issued_at, expires_at, consumed_at) values ('da-member@example.test', sha256('x'), :'root'::uuid, now() - interval '1 day', now() - interval '1 day' + interval '7 days', now());

-- ---- who may call
select tests.as_user(:'member'::uuid);
select throws_ok(format($$select public.begin_account_deletion(%L)$$, :'member'), '42501', null, 'a member cannot start a deletion through the API, not even their own');
select throws_ok(format($$select public.finish_account_deletion(%L)$$, :'member'), '42501', null, 'nor finish one');
select tests.as_anon();
select throws_ok($$select * from public.claim_deleting_accounts()$$, '42501', null, 'anonymous callers cannot claim');
select tests.as_postgres();

-- ---- the sole admin
set local role service_role;
select throws_ok(format($$select public.begin_account_deletion(%L)$$, :'root'), 'P0001', 'sole_admin', 'the only active admin cannot delete themselves');
reset role;
select is((select status from public.memberships where user_id = :'root'::uuid), 'active', 'and nothing changed');

-- ---- begin
set local role service_role;
select is(public.begin_account_deletion(:'member'::uuid), 'started', 'a deletion starts');
select is(public.begin_account_deletion(:'member'::uuid), 'resumed', 'a repeat resumes instead of failing');
reset role;
select is((select status from public.memberships where user_id = :'member'::uuid), 'deleting', 'the membership is deleting');
select is((select count(*)::int from auth.sessions where user_id = :'member'::uuid), 0, 'sessions ended');
select is((select count(*)::int from public.share_links where owner = :'member'::uuid), 0, 'links are gone at once');
select is(public.resolve_share(encode(sha256('da-token'), 'hex'), 'c')->>'state', 'unavailable', 'and unavailable');
select tests.as_user(:'member'::uuid);
select is((select count(*)::int from public.clothing_items), 0, 'private reads return nothing while deleting');
select tests.as_postgres();
select is((select count(*)::int from public.audit_events where action = 'account.deletion_started' and target = :'member'), 1, 'one audit row, however many times it ran');

-- ---- the cleanup finds it
select pg_sleep(0);
set local role service_role;
select is((select count(*)::int from public.claim_deleting_accounts(20) c where c.user_id = :'member'::uuid), 1, 'the scheduled cleanup claims an unfinished deletion');
select is((select count(*)::int from public.claim_deleting_accounts(20) c where c.user_id = :'member'::uuid), 0, 'under a lease: a second cleaner does not');
reset role;

-- ---- finish
set local role service_role;
select lives_ok(format($$select public.finish_account_deletion(%L)$$, :'member'), 'finishing succeeds');
reset role;
select is((select (stored_items, stored_bytes, reserved_items, reserved_bytes)::text from public.global_capacity), format('(%s,%s,%s,%s)', :g_si, :g_sb, :g_ri, :g_rb), 'the global books are exactly where they were before the member');
select is((select count(*)::int from public.allowlist where email_normalized = 'da-member@example.test'), 0, 'the email left the allowlist, so signing in again does not re-admit');
select is((select count(*)::int from public.invitations where email_normalized = 'da-member@example.test'), 0, 'and every invitation row for it');
select is((select count(*)::int from public.audit_events where target = 'da-member@example.test' or details::text like '%da-member@example.test%'), 0, 'and from the audit history');

-- the identity is not deleted yet (say the call failed): the cleanup must still find the account
set local role service_role;
select pg_sleep(0);
reset role;
update public.memberships set deletion_lease_until = now() - interval '1 second' where user_id = :'member'::uuid;
set local role service_role;
select is((select count(*)::int from public.claim_deleting_accounts(20) c where c.user_id = :'member'::uuid), 1, 'an account whose books are corrected but whose identity remains is still claimed');
select lives_ok(format($$select public.finish_account_deletion(%L)$$, :'member'), 'finishing again does nothing');
select is(public.begin_account_deletion(:'member'::uuid), 'resumed', 'and beginning again resumes');
reset role;
select is((select (stored_items, stored_bytes, reserved_items, reserved_bytes)::text from public.global_capacity), format('(%s,%s,%s,%s)', :g_si, :g_sb, :g_ri, :g_rb), 'nothing was subtracted twice');
select is((select count(*)::int from public.audit_events where action = 'account.deleted' and target = :'member'), 1, 'one audit row for the deletion');

-- deleting the identity removes the membership and everything it owned
delete from auth.users where id = :'member'::uuid;
select is((select count(*)::int from public.memberships where user_id = :'member'::uuid), 0, 'the membership is gone with the identity');
select is((select count(*)::int from public.clothing_items where owner = :'member'::uuid) + (select count(*)::int from public.image_assets where owner = :'member'::uuid)
  + (select count(*)::int from public.reservations where owner = :'member'::uuid) + (select count(*)::int from public.outfits where owner = :'member'::uuid), 0, 'and every row it owned');
set local role service_role;
select is((select count(*)::int from public.claim_deleting_accounts(20) c where c.user_id = :'member'::uuid), 0, 'nothing is left to claim');
select is(public.begin_account_deletion(:'member'::uuid), 'gone', 'beginning again reports it gone');
select lives_ok(format($$select public.finish_account_deletion(%L)$$, :'member'), 'and finishing does nothing');
reset role;
select is((select count(*)::int from public.memberships where user_id = :'other'::uuid), 1, 'another member is untouched');

select * from finish();
rollback;
