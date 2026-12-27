begin;
select plan(43);

select tests.create_user('sl-a@example.test') as a \gset
select tests.create_user('sl-b@example.test') as b \gset
insert into public.allowlist (email_normalized) values ('sl-a@example.test'), ('sl-b@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
insert into public.image_assets (id, owner, main_key, thumb_key, width, height, thumb_width, thumb_height, main_bytes, thumb_bytes, has_alpha, source_hash, encoded_hash)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, :'a', :'a' || '/img' || n || '/main.webp', :'a' || '/img' || n || '/thumb.webp', 100, 100, 50, 50, 1000, 200, true, repeat('a', 64), repeat('b', 64)
from generate_series(1, 4) n;
insert into public.clothing_items (id, owner, category_id, name, brand, size, notes, image_id) values
 ('00000000-0000-0000-0000-000000000001', :'a', :'cat', 'White shirt', 'Zara', 'M', 'secret-note-one', '40000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000002', :'a', :'cat', 'Blue jeans', null, '32', 'secret-note-two', '40000000-0000-0000-0000-000000000002');
insert into public.tags (id, owner, label) values ('60000000-0000-0000-0000-000000000001', :'a', 'office');
create function pg_temp.doc(ids uuid[], title text) returns jsonb language sql as $$
  select jsonb_build_object('composition', jsonb_build_object('schemaVersion', 1, 'aspectRatio', '4:5', 'background', '#ffffff', 'items',
      (select jsonb_agg(jsonb_build_object('clothingId', g, 'centerX', 0.5, 'centerY', 0.5, 'width', 0.5, 'height', 0.5, 'rotation', 0, 'flipX', false, 'zIndex', n - 1) order by n)
       from unnest(ids) with ordinality t(g, n))),
    'meta', jsonb_build_object('title', title, 'description', 'A plain look', 'mood', 'calm', 'occasion', 'work', 'seasons', '["spring"]'::jsonb, 'favorite', false, 'tagIds', '["60000000-0000-0000-0000-000000000001"]'::jsonb))
$$;
create function pg_temp.dig(n integer) returns text language sql as $$ select encode(sha256(convert_to('token-' || n, 'utf8')), 'hex') $$;

-- an unpublished outfit cannot be shared
select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 0, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'Look')) as rev1 \gset
select throws_ok(format($$select public.create_share_link('10000000-0000-0000-0000-000000000001', %L, '{name}', false, null)$$, pg_temp.dig(1)), 'P0001', 'not_published', 'a draft-only outfit cannot be shared');

-- publish once through the real functions
select tests.as_postgres();
select public.reserve_preview(:'a', '50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', :'rev1'::int, 1, 2000, 500);
select public.finalize_preview(:'a', '50000000-0000-0000-0000-000000000001', 2000, 500, 100, 120, 50, 60, true, repeat('c', 64));
select tests.as_user(:'a'::uuid);
select public.publish_outfit('10000000-0000-0000-0000-000000000001', :'rev1'::int, '50000000-0000-0000-0000-000000000001') as rev2 \gset

select throws_ok(format($$select public.create_share_link('10000000-0000-0000-0000-000000000009', %L, '{name}', false, null)$$, pg_temp.dig(1)), 'P0001', 'not_found', 'an unknown outfit is not found');
select throws_ok($$select public.create_share_link('10000000-0000-0000-0000-000000000001', 'nothex', '{name}', false, null)$$, 'P0001', 'invalid_selection', 'a malformed digest is refused');
select throws_ok(format($$select public.create_share_link('10000000-0000-0000-0000-000000000001', %L, '{name}', false, now() - interval '1 minute')$$, pg_temp.dig(1)), 'P0001', 'invalid_selection', 'an expiry in the past is refused');
select throws_ok(format($$select public.create_share_link('10000000-0000-0000-0000-000000000001', %L, '{name,notes}', false, null)$$, pg_temp.dig(1)), 'P0001', 'invalid_selection', 'a field that is not on the allowlist is refused');

select public.create_share_link('10000000-0000-0000-0000-000000000001', pg_temp.dig(1), array['name', 'description', 'tags', 'mood', 'occasion', 'seasons', 'garment_names', 'brands', 'sizes'], true, null) as l1 \gset
select public.create_share_link('10000000-0000-0000-0000-000000000001', pg_temp.dig(2), array['name'], false, now() + interval '1 day') as l2 \gset
select throws_ok(format($$select public.create_share_link('10000000-0000-0000-0000-000000000001', %L, '{name}', false, null)$$, pg_temp.dig(1)), 'P0001', 'conflict', 'the same secret cannot be registered twice');
select is((select active_links from public.usage where user_id = :'a'::uuid), 2, 'two live links are counted');
select throws_ok($$select token_digest from public.share_links$$, '42501', null, 'a client cannot read the digest column');
select is((select count(*)::int from public.share_links), 2, 'the owner sees both links');
select is((select fields from public.share_links where id = :'l2'::uuid), array['name'], 'with their fields');

-- another member sees and changes nothing
select tests.as_user(:'b'::uuid);
select is((select count(*)::int from public.share_links), 0, 'another member sees no links');
select throws_ok(format($$select public.revoke_share_link(%L)$$, :'l1'), 'P0001', 'not_found', 'and cannot revoke one');
select throws_ok(format($$select public.create_share_link('10000000-0000-0000-0000-000000000001', %L, '{name}', false, null)$$, pg_temp.dig(3)), 'P0001', 'not_found', 'nor create one on an outfit that is not theirs');

-- the public functions are for the service role only
select throws_ok(format($$select public.resolve_share(%L, 'x')$$, pg_temp.dig(1)), '42501', null, 'a signed-in member cannot call the public read');
select tests.as_anon();
select throws_ok(format($$select public.resolve_share_image(%L, 'x')$$, pg_temp.dig(1)), '42501', null, 'nor can an anonymous caller');
select throws_ok($$select * from public.share_links$$, '42501', null, 'or read the table');

-- projection: two links, two different bodies
select tests.as_postgres();
select public.resolve_share(pg_temp.dig(1), 'c1') as r1 \gset
select public.resolve_share(pg_temp.dig(2), 'c1') as r2 \gset
select is(:'r1'::jsonb->>'state', 'ready', 'a live link is ready');
select is(:'r1'::jsonb->'garments', '[{"name":"White shirt","brand":"Zara","size":"M"},{"name":"Blue jeans","size":"32"}]'::jsonb, 'the first link shows names, brands and sizes in stacking order');
select is(:'r1'::jsonb->'tags', '["office"]'::jsonb, 'and tags');
select is(:'r2'::jsonb - 'stamp', '{"state":"ready","ratio":"4:5","download":false,"name":"Look"}'::jsonb, 'the second link shows the name and nothing else');
select ok((:'r2'::jsonb - 'stamp')::text !~ '"(size|brand|garments|tags|description)"' and (:'r2'::jsonb - 'stamp')::text !~ '(32|Zara|office)', 'its raw body has no size, brand or tag at all');
-- a link that shows garment names and brands but not sizes
select tests.as_user(:'a'::uuid);
select public.create_share_link('10000000-0000-0000-0000-000000000001', pg_temp.dig(6), array['garment_names', 'brands'], false, null) as l3 \gset
select tests.as_postgres();
select public.resolve_share(pg_temp.dig(6), 'c1') as r3 \gset
select is(:'r3'::jsonb->'garments', '[{"name":"White shirt","brand":"Zara"},{"name":"Blue jeans"}]'::jsonb, 'a link without sizes has names and brands only');
select ok((:'r3'::jsonb - 'stamp')::text !~ '"size"' and (:'r3'::jsonb - 'stamp')::text !~ '"name":"Look"' and (:'r3'::jsonb - 'stamp')::text !~ '(32|"M")', 'and its raw body has no size and no outfit name');
select tests.as_user(:'a'::uuid);
select public.revoke_share_link(:'l3'::uuid);
select tests.as_postgres();
select ok(:'r1'::text !~ 'secret-note' and :'r1'::text !~ :'a' and :'r1'::text !~ '10000000-0000' and :'r1'::text !~ '00000000-0000-0000' and :'r1'::text !~ '40000000', 'neither body has notes, the owner, an outfit, garment or asset id');
select ok(:'r1'::text !~ 'sl-a@example' and :'r1'::text !~ 'img1', 'nor an email or a storage path');
select is((public.resolve_share_image(pg_temp.dig(1), 'c1'))->>'key', (select a.main_key from public.image_assets a join public.outfit_versions v on v.preview_asset = a.id where v.outfit = '10000000-0000-0000-0000-000000000001' and v.kind = 'published'), 'the image rendition names the current preview');

-- a draft edit stays private
select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), :'rev2'::int, pg_temp.doc(array['00000000-0000-0000-0000-000000000001']::uuid[], 'Look, draft edit'));
select tests.as_postgres();
select is(public.resolve_share(pg_temp.dig(2), 'c1')->>'name', 'Look', 'a draft change does not reach the public view');

-- every kind of unavailable is the same answer
select is(public.resolve_share(pg_temp.dig(99), 'c1'), '{"state":"unavailable"}'::jsonb, 'an invented token is unavailable');
select is(public.resolve_share('short', 'c1'), '{"state":"unavailable"}'::jsonb, 'and so is a malformed one');
select tests.as_user(:'a'::uuid);
select public.revoke_share_link(:'l2'::uuid);
select public.revoke_share_link(:'l2'::uuid);
select tests.as_postgres();
select is(public.resolve_share(pg_temp.dig(2), 'c1'), '{"state":"unavailable"}'::jsonb, 'a revoked link is the same answer');
select is(public.resolve_share_image(pg_temp.dig(2), 'c1'), '{"state":"unavailable"}'::jsonb, 'for the image too');
select is(public.resolve_share(pg_temp.dig(1), 'c1')->>'state', 'ready', 'while the other link still works');
update public.share_links set expires_at = now() - interval '1 second' where id = :'l1'::uuid;
select is(public.resolve_share(pg_temp.dig(1), 'c1'), '{"state":"unavailable"}'::jsonb, 'an expired link is the same answer');
update public.share_links set expires_at = null where id = :'l1'::uuid;
select tests.as_postgres();
update public.memberships set status = 'suspended' where user_id = :'a'::uuid;
select is(public.resolve_share(pg_temp.dig(1), 'c1'), '{"state":"unavailable"}'::jsonb, 'a suspended owner makes it the same answer');
update public.memberships set status = 'active' where user_id = :'a'::uuid;

-- a preview that no longer matches the garments is never served
update public.clothing_items set image_id = '40000000-0000-0000-0000-000000000003' where id = '00000000-0000-0000-0000-000000000001';
select is(public.resolve_share(pg_temp.dig(1), 'c1'), '{"state":"refreshing"}'::jsonb, 'a replaced garment image gives a refresh state, with no fields');
select is(public.resolve_share_image(pg_temp.dig(1), 'c1'), '{"state":"refreshing"}'::jsonb, 'and no image key');
update public.clothing_items set image_id = '40000000-0000-0000-0000-000000000001' where id = '00000000-0000-0000-0000-000000000001';

-- limits: revoked and expired links do not count
update public.user_quotas set max_links = 2 where user_id = :'a'::uuid;
select tests.as_user(:'a'::uuid);
select public.create_share_link('10000000-0000-0000-0000-000000000001', pg_temp.dig(4), '{name}', false, null);
select throws_ok(format($$select public.create_share_link('10000000-0000-0000-0000-000000000001', %L, '{name}', false, null)$$, pg_temp.dig(5)), 'P0001', 'link_limit', 'the link limit is enforced');
select is((select active_links from public.usage where user_id = :'a'::uuid), 2, 'the usage counter follows');

-- anonymous traffic is limited per client, for real and invented tokens alike
select tests.as_postgres();
select ok((select count(*) filter (where r->>'state' = 'throttled') from (select public.resolve_share(pg_temp.dig(1000 + n), 'busy') r from generate_series(1, 100) n) x) >= 10, 'a client over its per-minute limit is throttled');
select is(public.resolve_share(pg_temp.dig(1), 'quiet')->>'state', 'ready', 'while another client is not');

-- deleting the outfit removes its links
select tests.as_user(:'a'::uuid);
select revision as orev from public.outfits where id = '10000000-0000-0000-0000-000000000001' \gset
select public.delete_outfit('10000000-0000-0000-0000-000000000001', :'orev'::int);
select is((select count(*)::int from public.share_links), 0, 'the links go with the outfit');
select is((select active_links from public.usage where user_id = :'a'::uuid), 0, 'and the counter is back to zero');
select tests.as_postgres();
select is(public.resolve_share(pg_temp.dig(1), 'quiet2'), '{"state":"unavailable"}'::jsonb, 'a link to a deleted outfit is the same answer');

select * from finish();
rollback;
