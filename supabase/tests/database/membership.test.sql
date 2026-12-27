begin;
select plan(66);

-- identities
select tests.create_user('Pgtap-Operator@Example.test') as operator \gset
select tests.create_user('pgtap-member@example.test') as member \gset
select tests.create_user('pgtap-stranger@example.test') as stranger \gset
select tests.create_user('pgtap-invitee@example.test') as invitee \gset
select tests.create_user('pgtap-unverified@example.test', false) as unverified \gset
insert into public.allowlist (email_normalized) values ('pgtap-unverified@example.test');

insert into public.allowlist (email_normalized, initial_role) values ('pgtap-operator@example.test', 'admin'), ('pgtap-member@example.test', 'user');

-- ---- admission: allowlist, replay, provisioning
select tests.as_user(:'operator'::uuid);
select is((public.activate()->>'role'), 'admin', 'allowlisted operator activates as admin (case-insensitive email)');
select is((public.activate()->>'created'), 'false', 'replay is idempotent');
select tests.as_user(:'member'::uuid);
select is((public.activate()->>'role'), 'user', 'allowlisted member activates as user');
select tests.as_postgres();
select is((select count(*)::int from public.memberships where user_id = :'member'::uuid), 1, 'one membership');
select is((select count(*)::int from public.profiles where user_id = :'member'::uuid), 1, 'one profile');
select is((select count(*)::int from public.user_settings where user_id = :'member'::uuid), 1, 'one settings row');
select is((select max_items from public.user_quotas where user_id = :'member'::uuid), 200, 'quota snapshot from defaults');
select is((select count(*)::int from public.usage where user_id = :'member'::uuid), 1, 'one usage row');
select is((select count(*)::int from public.audit_events where action = 'membership.activated' and target = :'member'), 1, 'activation audited once');

-- ---- denied: unlisted, unverified, anonymous, missing token
select tests.as_user(:'stranger'::uuid);
select throws_ok($$select public.activate()$$, '42501', 'admission_denied', 'unlisted identity cannot activate');
select throws_ok($$select public.activate('not-a-real-token')$$, '42501', 'admission_denied', 'bad token cannot activate');
select tests.as_user(:'unverified'::uuid);
select throws_ok($$select public.activate()$$, '42501', 'admission_denied', 'unverified email cannot activate even if allowlisted');
select tests.as_anon();
select throws_ok($$select public.activate()$$, '42501', null, 'anonymous cannot call activate');
select tests.as_postgres();
select is((select count(*)::int from public.memberships where user_id in (:'stranger'::uuid, :'unverified'::uuid)), 0, 'no membership for denied identities');
select is((select count(*)::int from public.user_quotas where user_id in (:'stranger'::uuid, :'unverified'::uuid)), 0, 'no quota for denied identities');

-- ---- pending identity reads and writes nothing
select tests.as_user(:'stranger'::uuid);
select is((select count(*)::int from public.profiles), 0, 'pending user sees no profiles');
select is((select count(*)::int from public.user_settings), 0, 'pending user sees no settings');
select is((select count(*)::int from public.memberships), 0, 'pending user has no membership row');
select throws_ok($$insert into public.memberships (user_id, role, source) values (auth.uid(), 'admin', 'allowlist')$$, '42501', null, 'pending user cannot self-insert membership');

-- ---- role integrity
select tests.as_user(:'member'::uuid);
select throws_ok($$update public.memberships set role = 'admin' where user_id = auth.uid()$$, '42501', null, 'member cannot self-promote');
select throws_ok($$update public.memberships set status = 'active'$$, '42501', null, 'member cannot change status');
select throws_ok($$insert into public.allowlist (email_normalized) values ('pgtap-x@example.test')$$, '42501', null, 'member cannot edit allowlist');
select throws_ok($$select public.create_invitation('pgtap-x@example.test')$$, '42501', 'forbidden', 'non-admin cannot invite');
select throws_ok($$select token_digest from public.invitations$$, '42501', null, 'digest column is not readable');
select throws_ok($$update public.user_quotas set max_items = 99999$$, '42501', null, 'member cannot raise own quota');
select throws_ok($$update public.profiles set email_normalized = 'evil@example.test'$$, '42501', null, 'member cannot change identity email');
select is((select count(*)::int from public.allowlist), 0, 'member sees no allowlist');
select tests.as_postgres();
select is((select role from public.memberships where user_id = :'member'::uuid), 'user', 'role unchanged after attempts');

-- ---- invitations
select tests.as_user(:'operator'::uuid);
select (public.create_invitation('Pgtap-Invitee@Example.test')) as tok \gset
select is(length(:'tok'), 64, 'token is 32 random bytes hex');
select tests.as_postgres();
select is((select count(*)::int from public.invitations where token_digest = sha256(convert_to(:'tok', 'utf8'))), 1, 'digest stored');
select is((select count(*)::int from public.invitations where encode(token_digest, 'hex') = :'tok'), 0, 'raw token not stored');
select is((select expires_at - issued_at from public.invitations limit 1), interval '7 days', 'seven-day validity');
select tests.as_user(:'stranger'::uuid);
select throws_ok(format($$select public.activate(%L)$$, :'tok'), '42501', 'admission_denied', 'token for another email is useless');
select tests.as_user(:'invitee'::uuid);
select is((public.activate(:'tok')->>'created'), 'true', 'matching token activates');
select is((public.activate(:'tok')->>'created'), 'false', 'replay after consumption is idempotent');
select tests.as_postgres();
select is((select count(*)::int from public.invitations where consumed_by = :'invitee'::uuid), 1, 'consumed exactly once');
select is((select source from public.memberships where user_id = :'invitee'::uuid), 'invitation', 'source recorded');

-- expired and revoked tokens
select tests.create_user('pgtap-late@example.test') as late \gset
insert into public.invitations (email_normalized, token_digest, issued_at, expires_at)
  values ('pgtap-late@example.test', sha256(convert_to('expired-token', 'utf8')), now() - interval '8 days', now() - interval '1 day');
select tests.as_user(:'late'::uuid);
select throws_ok($$select public.activate('expired-token')$$, '42501', 'admission_denied', 'expired invitation rejected');
select tests.as_user(:'operator'::uuid);
select (public.create_invitation('pgtap-late@example.test')) as tok2 \gset
select tests.as_postgres();
select id as inv2 from public.invitations where token_digest = sha256(convert_to(:'tok2', 'utf8')) \gset
select tests.as_user(:'operator'::uuid);
select public.revoke_invitation(:'inv2'::uuid);
select tests.as_user(:'late'::uuid);
select throws_ok(format($$select public.activate(%L)$$, :'tok2'), '42501', 'admission_denied', 'revoked invitation rejected');

-- ---- isolation: peers and admins
select tests.as_user(:'member'::uuid);
select is((select count(*)::int from public.profiles), 1, 'member sees only own profile');
select is((select count(*)::int from public.usage), 1, 'member sees only own usage');
with u as (update public.user_settings set theme = 'dark' where user_id = :'invitee'::uuid returning 1) select is((select count(*)::int from u), 0, 'cannot update a peer''s settings');
with u as (update public.user_settings set theme = 'dark', locale = 'fr' where user_id = :'member'::uuid returning 1) select is((select count(*)::int from u), 1, 'can update own preferences');
select throws_ok($$update public.user_settings set locale = 'de'$$, '23514', null, 'locale constraint enforced');
select tests.as_user(:'operator'::uuid);
select is((select count(*)::int from public.profiles where user_id <> auth.uid()), 0, 'admin cannot read other profiles');
select is((select count(*)::int from public.user_settings where user_id <> auth.uid()), 0, 'admin cannot read other settings');
select cmp_ok((select count(*)::int from public.usage), '>=', 3, 'admin reads aggregate usage');

-- ---- display preference ranges (design system)
select tests.as_user(:'invitee'::uuid);
select is((select columns_tablet::int from public.user_settings), 5, 'tablet default 5');
select is((select columns_desktop::int from public.user_settings), 6, 'desktop default 6');
select throws_ok($$update public.user_settings set columns_phone = 1$$, '23514', null, 'phone columns below 2 rejected');
select throws_ok($$update public.user_settings set columns_desktop = 11$$, '23514', null, 'desktop columns above 10 rejected');
select throws_ok($$update public.user_settings set batch_size = 30$$, '23514', null, 'batch size must be 25, 50 or 100');
select lives_ok($$update public.user_settings set batch_size = 100, columns_tablet = 3$$, 'valid preference accepted');

-- ---- hook
select tests.as_postgres();
select is(public.hook_before_user_created('{"user":{"email":"PGTAP-MEMBER@example.test"}}'::jsonb), '{}'::jsonb, 'hook admits allowlisted email');
select is((public.hook_before_user_created('{"user":{"email":"pgtap-nobody@example.test"}}'::jsonb)->'error'->>'http_code'), '403', 'hook rejects unlisted email');
select is((public.hook_before_user_created('{"user":{}}'::jsonb)->'error'->>'http_code'), '403', 'hook rejects missing email');
select is((public.hook_before_user_created('{"user":{"email":"pgtap-invitee@example.test"}}'::jsonb)->'error'->>'http_code'), '403', 'hook rejects consumed invitation');
select tests.as_anon();
select throws_ok($$select public.hook_before_user_created('{}'::jsonb)$$, '42501', null, 'clients cannot call the hook');

-- ---- suspension and teardown
select tests.as_postgres();
insert into auth.sessions (id, user_id) values (gen_random_uuid(), :'member'::uuid);
select is((select count(*)::int from auth.sessions where user_id = :'member'::uuid), 1, 'session exists before suspension');
update public.memberships set status = 'suspended' where user_id = :'member'::uuid;
select is((select count(*)::int from auth.sessions where user_id = :'member'::uuid), 0, 'suspension removes sessions');
select tests.as_user(:'member'::uuid);
select is((select count(*)::int from public.profiles), 0, 'suspended user reads no profile');
select is((select count(*)::int from public.usage), 0, 'suspended user reads no usage');
select is((select status from public.memberships), 'suspended', 'suspended user can still see own status');
select is((public.activate()->>'status'), 'suspended', 'activate does not reactivate');
with u as (update public.user_settings set theme = 'light' returning 1) select is((select count(*)::int from u), 0, 'suspended user updates zero settings rows');
select tests.as_postgres();
select is((select theme from public.user_settings where user_id = :'member'::uuid), 'dark', 'settings unchanged by suspended user');

select * from finish();
rollback;
