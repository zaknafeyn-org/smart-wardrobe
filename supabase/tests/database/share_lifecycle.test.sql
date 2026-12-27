begin;
select plan(13);

select tests.create_user('sy-a@example.test') as a \gset
insert into public.allowlist (email_normalized) values ('sy-a@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_postgres();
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
create function pg_temp.dig(n integer) returns text language sql as $$ select encode(sha256(convert_to('token-' || n, 'utf8')), 'hex') $$;
-- one preview prepared and published through the real functions
create function pg_temp.publish(oid uuid, uid uuid, rev integer, op uuid) returns integer language plpgsql as $$
declare r integer;
begin
  perform tests.as_postgres();
  perform public.reserve_preview(uid, op, oid, rev, 1, 2000, 500);
  perform public.finalize_preview(uid, op, 2000, 500, 100, 120, 50, 60, true, repeat('c', 64));
  perform tests.as_user(uid);
  select public.publish_outfit(oid, rev, op) into r;
  return r;
end $$;

select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 0, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'Both')) as r1 \gset
select pg_temp.publish('10000000-0000-0000-0000-000000000001', :'a'::uuid, :'r1'::int, '50000000-0000-0000-0000-000000000001') as p1 \gset
select public.save_draft('10000000-0000-0000-0000-000000000002', gen_random_uuid(), 0, pg_temp.doc(array['00000000-0000-0000-0000-000000000001']::uuid[], 'Only one')) as r2 \gset
select pg_temp.publish('10000000-0000-0000-0000-000000000002', :'a'::uuid, :'r2'::int, '50000000-0000-0000-0000-000000000002') as p2 \gset
-- O2 gets a draft that also uses garment Two
select public.save_draft('10000000-0000-0000-0000-000000000002', gen_random_uuid(), :'p2'::int, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'Only one, grown'));

select public.create_share_link('10000000-0000-0000-0000-000000000001', pg_temp.dig(1), '{name}', false, null);
select public.create_share_link('10000000-0000-0000-0000-000000000002', pg_temp.dig(2), '{name}', false, null);
select public.create_share_link('10000000-0000-0000-0000-000000000002', pg_temp.dig(3), '{name}', false, now() + interval '1 day');
select public.create_share_link('10000000-0000-0000-0000-000000000002', pg_temp.dig(4), '{name}', false, null) as dead \gset
select public.revoke_share_link(:'dead'::uuid);

-- republishing replaces the publication row but keeps its links
select revision as orev from public.outfits where id = '10000000-0000-0000-0000-000000000001' \gset
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), :'orev'::int, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'Both again')) as r1b \gset
select pg_temp.publish('10000000-0000-0000-0000-000000000001', :'a'::uuid, :'r1b'::int, '50000000-0000-0000-0000-000000000003');
set constraints all immediate;
set constraints all deferred;
select is((select count(*)::int from public.share_links where outfit = '10000000-0000-0000-0000-000000000001'), 1, 'republishing an outfit keeps its links');
select tests.as_postgres();
select is(public.resolve_share(pg_temp.dig(1), 'c')->>'state', 'ready', 'and they serve the new publication');

-- archive the garment both outfits use and ask what removing it would do
select tests.as_user(:'a'::uuid);
select public.bulk_update(array['00000000-0000-0000-0000-000000000001']::uuid[], '{"archived": true}'::jsonb);
select public.deletion_impact('00000000-0000-0000-0000-000000000001') as imp \gset
select is((:'imp'::jsonb)->'outfits'->0->>'outcome', 'remove_layers', 'the first outfit only loses a layer');
select is((:'imp'::jsonb)->'outfits'->1->>'outcome', 'remove_publication', 'the second loses its publication and keeps a draft');
select is((:'imp'::jsonb)->'links', '[{"outfit":"10000000-0000-0000-0000-000000000002","title":"Only one","count":2}]'::jsonb, 'the preview lists the live links of that outfit only, not revoked ones and not those of an outfit that keeps its publication');

-- a link created after the member looked stops the purge
select public.create_share_link('10000000-0000-0000-0000-000000000002', pg_temp.dig(5), '{name}', false, null);
select throws_ok(format($$select public.purge_item('00000000-0000-0000-0000-000000000001', %L::jsonb, gen_random_uuid())$$, :'imp'), 'P0001', 'impact_changed', 'a link created after the preview changes the impact and stops the purge');
select public.deletion_impact('00000000-0000-0000-0000-000000000001') as imp2 \gset
select is((:'imp2'::jsonb)->'links'->0->>'count', '3', 'the new preview counts it');

select public.purge_item('00000000-0000-0000-0000-000000000001', :'imp2'::jsonb, gen_random_uuid());
set constraints all immediate;
set constraints all deferred;
select is((select count(*)::int from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000002' and kind = 'published'), 0, 'the purge removed the second outfit''s publication');
select is((select count(*)::int from public.share_links where outfit = '10000000-0000-0000-0000-000000000002'), 0, 'and all of its links with it, revoked ones included');
select is((select count(*)::int from public.share_links where outfit = '10000000-0000-0000-0000-000000000001'), 1, 'while the first outfit''s link is untouched');
select is((select count(*)::int from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000002' and kind = 'draft'), 1, 'and its draft stays');
select is((select active_links from public.usage where user_id = :'a'::uuid), 1, 'the usage counter follows');
select tests.as_postgres();
select is(public.resolve_share(pg_temp.dig(2), 'c'), '{"state":"unavailable"}'::jsonb, 'a removed link is unavailable');

select * from finish();
rollback;
