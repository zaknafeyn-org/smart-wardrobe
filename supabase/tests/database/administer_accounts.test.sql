begin;
select plan(43);

select tests.create_user('ad-root@example.test') as root \gset
select tests.create_user('ad-second@example.test') as second \gset
select tests.create_user('ad-member@example.test') as member \gset
select tests.create_user('ad-other@example.test') as other \gset
select tests.create_user('ad-late@example.test') as late \gset
select tests.create_user('ad-nobody@example.test') as nobody \gset
insert into public.allowlist (email_normalized, initial_role) values
  ('ad-root@example.test', 'admin'), ('ad-second@example.test', 'admin'), ('ad-member@example.test', 'user'), ('ad-other@example.test', 'user');
select tests.as_user(:'root'::uuid); select public.activate();
select tests.as_user(:'second'::uuid); select public.activate();
select tests.as_user(:'member'::uuid); select public.activate();
select tests.as_user(:'other'::uuid); select public.activate();

-- the member owns a wardrobe the admin must never see: a garment, a published outfit and a link
select tests.as_postgres();
select id as cat from public.categories where owner = :'member'::uuid limit 1 \gset
insert into public.image_assets (id, owner, main_key, thumb_key, width, height, thumb_width, thumb_height, main_bytes, thumb_bytes, has_alpha, source_hash, encoded_hash)
  values ('41000000-0000-0000-0000-000000000001', :'member', :'member' || '/a/main.webp', :'member' || '/a/thumb.webp', 100, 100, 50, 50, 1000, 200, true, repeat('a', 64), repeat('b', 64));
insert into public.clothing_items (id, owner, category_id, name, image_id) values ('42000000-0000-0000-0000-000000000001', :'member', :'cat', 'Secret coat', '41000000-0000-0000-0000-000000000001');
select tests.as_user(:'member'::uuid);
select public.save_draft('43000000-0000-0000-0000-000000000001', gen_random_uuid(), 0,
  jsonb_build_object('composition', jsonb_build_object('schemaVersion', 1, 'aspectRatio', '4:5', 'background', '#ffffff', 'items', jsonb_build_array(jsonb_build_object('clothingId', '42000000-0000-0000-0000-000000000001', 'centerX', 0.5, 'centerY', 0.5, 'width', 0.5, 'height', 0.5, 'rotation', 0, 'flipX', false, 'zIndex', 0))),
    'meta', jsonb_build_object('title', 'Private look', 'seasons', '[]'::jsonb, 'favorite', false, 'tagIds', '[]'::jsonb)));

-- ---- who may call what
select tests.as_user(:'member'::uuid);
select throws_ok($$select public.admin_add_allowlist('x@example.test')$$, '42501', null, 'a member cannot add to the allowlist');
select throws_ok(format($$select public.admin_set_quota(%L, 1, 1, 1, 1)$$, :'member'), '42501', null, 'a member cannot change a limit, not even their own');
select throws_ok($$select public.admin_set_defaults(1, 1, 1, 1)$$, '42501', null, 'a member cannot change defaults');
select throws_ok($$select public.admin_set_global(1, 1)$$, '42501', null, 'a member cannot change the global ceiling');
select throws_ok(format($$select public.admin_set_role(%L, 'admin')$$, :'member'), '42501', null, 'a member cannot promote themselves');
select throws_ok(format($$select public.admin_set_status(%L, 'suspended')$$, :'other'), '42501', null, 'a member cannot suspend anyone');
select throws_ok($$select public.admin_members()$$, '42501', null, 'a member cannot list members');
select throws_ok($$select public.admin_audit()$$, '42501', null, 'a member cannot read the audit history');
select throws_ok(format($$update public.memberships set role = 'admin' where user_id = %L$$, :'member'), '42501', null, 'direct role updates are denied');
select tests.as_anon();
select throws_ok($$select public.admin_members()$$, '42501', null, 'anonymous callers cannot administer');

-- ---- allowlist
select tests.as_user(:'root'::uuid);
select public.admin_add_allowlist('  Ad-Late@Example.TEST ');
select throws_ok($$select public.admin_add_allowlist('not-an-email')$$, '22023', null, 'an invalid email is refused');
select throws_ok($$select public.admin_add_allowlist('a@example.test', 'owner')$$, '22023', null, 'an unknown role is refused');
select tests.as_user(:'late'::uuid);
select is(public.activate()->>'role', 'user', 'a person added to the allowlist can activate');
select tests.as_user(:'root'::uuid);
select public.admin_remove_allowlist('ad-member@example.test');
select tests.as_postgres();
select is((select status from public.memberships where user_id = :'member'::uuid), 'active', 'removing an allowlist entry leaves an existing member active');
select tests.as_user(:'root'::uuid);
select is((select count(*)::int from public.audit_events where action in ('allowlist.added', 'allowlist.removed') and actor = :'root'::uuid), 2, 'both changes are audited');

-- ---- limits and defaults
select public.admin_set_quota(:'member'::uuid, 150, 1000000, 80, 5);
select tests.as_postgres();
select is((select max_items from public.user_quotas where user_id = :'member'::uuid), 150, 'the member limit changed');
select is((select count(*)::int from public.audit_events where action = 'quota.set' and target = :'member' and details->'from'->>'items' = '200' and details->'to'->>'items' = '150'), 1, 'with before and after in the audit');
update public.usage set item_count = 190 where user_id = :'member'::uuid;
select tests.as_user(:'root'::uuid);
select lives_ok(format($$select public.admin_set_quota(%L, 10, 1000000, 80, 5)$$, :'member'), 'a limit may be set below current usage');
select is((select item_count from public.usage where user_id = :'member'::uuid)::int, 190, 'content and counters are untouched by a reduction');
select throws_ok(format($$select public.admin_set_quota(%L, -1, 1, 1, 1)$$, :'member'), '22023', null, 'a negative limit is refused');
select throws_ok($$select public.admin_set_quota(gen_random_uuid(), 1, 1, 1, 1)$$, 'P0001', 'not_found', 'an unknown member is refused');
select public.admin_set_defaults(7, 7000000, 9, 3);
select tests.as_postgres();
select is((select max_items from public.user_quotas where user_id = :'other'::uuid), 200, 'a change of defaults does not touch existing members');
select tests.as_user(:'nobody'::uuid); select throws_ok($$select public.activate()$$, '42501', null, 'a stranger still cannot activate');
select tests.as_postgres();
insert into public.allowlist (email_normalized) values ('ad-nobody@example.test');
select tests.as_user(:'nobody'::uuid); select public.activate();
select tests.as_postgres();
select is((select (max_items, max_bytes, max_outfits, max_links)::text from public.user_quotas where user_id = :'nobody'::uuid), '(7,7000000,9,3)', 'a member activated afterwards inherits the new defaults');
select tests.as_user(:'root'::uuid);
select public.admin_set_global(100, 5000000);
select is((public.admin_capacity()->'global'->>'maxBytes')::bigint, 5000000::bigint, 'the global ceiling changed and shows in the capacity read');

-- ---- isolation: the admin changed a limit and still sees nothing of the wardrobe
select is((select count(*)::int from public.clothing_items), 0, 'the admin reads no garment of another member');
select is((select count(*)::int from public.outfits), 0, 'no outfit');
select is((select count(*)::int from public.image_assets), 0, 'no image record');
select is((select count(*)::int from storage.objects where bucket_id = 'wardrobe'), 0, 'no stored object');
select is((select count(*)::int from public.share_links), 0, 'no link');
select is((select count(*)::int from jsonb_array_elements(public.admin_members()) e where e::text ~* '(secret coat|private look|main\.webp)'), 0, 'the member list carries no wardrobe content');
select is((select e->'usage'->>'items' from jsonb_array_elements(public.admin_members()) e where e->>'userId' = :'member'), '190', 'but it does carry the counters');

-- ---- roles and suspension
select throws_ok(format($$select public.admin_set_role(%L, 'user')$$, :'root'), 'P0001', 'self_change', 'an admin cannot change their own role');
select throws_ok(format($$select public.admin_set_status(%L, 'suspended')$$, :'root'), 'P0001', 'self_change', 'or suspend themselves');
select public.admin_set_role(:'second'::uuid, 'user');
select tests.as_user(:'second'::uuid);
select throws_ok(format($$select public.admin_set_role(%L, 'user')$$, :'root'), '42501', null, 'the demoted admin loses the power at once, so two admins cannot demote each other');
select tests.as_user(:'root'::uuid);
select public.admin_set_role(:'second'::uuid, 'admin');

select tests.as_postgres();
insert into auth.sessions (id, user_id) values (gen_random_uuid(), :'member'::uuid);
select tests.as_user(:'root'::uuid);
select public.admin_set_status(:'member'::uuid, 'suspended');
select tests.as_postgres();
select is((select count(*)::int from auth.sessions where user_id = :'member'::uuid), 0, 'suspension ends the member''s sessions');
-- the access token is still valid for a while: every entry point must fail on its own
select tests.as_user(:'member'::uuid);
select is((select count(*)::int from public.clothing_items), 0, 'a suspended member reads nothing with a live token');
select throws_ok($$select public.save_draft(gen_random_uuid(), gen_random_uuid(), 0, '{}'::jsonb)$$, '42501', null, 'cannot save');
select throws_ok($$select public.create_share_link('43000000-0000-0000-0000-000000000001', repeat('a', 64), '{name}', false, null)$$, '42501', null, 'cannot create a link');
select tests.as_postgres();
select throws_ok(format($$select public.reserve_upload(%L, gen_random_uuid(), 1000, 100)$$, :'member'), '42501', null, 'the upload function refuses the suspended member');
select tests.as_user(:'root'::uuid);
select public.admin_set_status(:'member'::uuid, 'active');
select tests.as_user(:'member'::uuid);
select is((select count(*)::int from public.clothing_items), 1, 'reactivation restores access');

-- ---- audit and the history reader
select tests.as_user(:'root'::uuid);
select is((select count(*)::int from jsonb_array_elements(public.admin_audit(200)) e where e->>'actor' = 'ad-root@example.test' and e->>'action' in ('role.changed', 'membership.suspended', 'membership.reactivated', 'defaults.set', 'capacity.set', 'quota.set')), 8, 'every administrative change is in the history');
select is((select e->>'action' from jsonb_array_elements(public.admin_audit(200)) e where e->>'actor' = 'ad-root@example.test' limit 1), 'membership.reactivated', 'newest first');

select * from finish();
rollback;
