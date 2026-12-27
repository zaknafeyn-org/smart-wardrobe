begin;
select plan(39);

select tests.create_user('pg-a@example.test') as a \gset
select tests.create_user('pg-b@example.test') as b \gset
insert into public.allowlist (email_normalized) values ('pg-a@example.test'), ('pg-b@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
select id as catb from public.categories where owner = :'b'::uuid and seed_key = 'tops' \gset
insert into public.image_assets (id, owner, main_key, thumb_key, width, height, thumb_width, thumb_height, main_bytes, thumb_bytes, has_alpha, source_hash, encoded_hash, kind)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, :'a', :'a' || '/i' || n || '/main.webp', :'a' || '/i' || n || '/thumb.webp', 100, 100, 50, 50,
  case when n <= 3 then 1000 else 700 end, case when n <= 3 then 200 else 100 end, true, repeat('a', 64), repeat('b', 64), case when n <= 3 then 'item' else 'preview' end
from generate_series(1, 5) n;
-- '00000000-0000-0000-0000-000000000001' is the dress; '00000000-0000-0000-0000-000000000002' a shirt; '00000000-0000-0000-0000-000000000003' a coat. Assets 4 and 5 are previews of Y and Z.
insert into public.clothing_items (id, owner, category_id, name, image_id, archived_at) values
 ('00000000-0000-0000-0000-000000000001', :'a', :'cat', 'Dress', '40000000-0000-0000-0000-000000000001', null),
 ('00000000-0000-0000-0000-000000000002', :'a', :'cat', 'Shirt', '40000000-0000-0000-0000-000000000002', null),
 ('00000000-0000-0000-0000-000000000003', :'a', :'cat', 'Coat',  '40000000-0000-0000-0000-000000000003', null);
insert into public.clothing_items (id, owner, category_id, name) values ('00000000-0000-0000-0000-0000000000b1', :'b', :'catb', 'Foreign');
select format($f$
create function pg_temp.doc(ids uuid[], title text) returns jsonb language sql as $$
  select jsonb_build_object('composition', jsonb_build_object('schemaVersion', 1, 'aspectRatio', '5:4', 'background', null, 'items',
      (select jsonb_agg(jsonb_build_object('clothingId', g, 'centerX', 0.25 + n / 10.0, 'centerY', 0.5, 'width', 0.5, 'height', 0.5, 'rotation', 10 * n, 'flipX', false, 'zIndex', n - 1) order by n)
       from unnest(ids) with ordinality t(g, n))),
    'meta', jsonb_build_object('title', title, 'seasons', '[]'::jsonb, 'favorite', false, 'tagIds', '[]'::jsonb))
$$
$f$) \gexec
create function pg_temp.mk(o uuid, ids uuid[], title text, expected int) returns int language sql as $$
  select public.save_draft(o, gen_random_uuid(), expected, pg_temp.doc(ids, title))
$$;

-- X: published (dress, shirt, coat) + draft (dress, shirt)      -> layers removed in both
-- Y: published (dress)                                          -> the outfit goes (the acceptance case)
-- Z: published (dress) + draft (dress, coat)                    -> the publication goes, the draft stays
-- U: published (shirt, dress) + draft (dress)                   -> the draft goes, the publication stays
-- W: draft only (dress, coat)                                   -> layers removed
-- V: draft only (dress)                                         -> the outfit goes
-- N: published (shirt, coat), no dress                          -> untouched
select tests.as_user(:'a'::uuid);
select pg_temp.mk('10000000-0000-0000-0000-000000000001', array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003']::uuid[], 'X', 0);
select pg_temp.mk('10000000-0000-0000-0000-000000000002', array['00000000-0000-0000-0000-000000000001']::uuid[], 'Y', 0);
select pg_temp.mk('10000000-0000-0000-0000-000000000003', array['00000000-0000-0000-0000-000000000001']::uuid[], 'Z', 0);
select pg_temp.mk('10000000-0000-0000-0000-000000000004', array['00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001']::uuid[], 'U', 0);
select pg_temp.mk('10000000-0000-0000-0000-000000000005', array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003']::uuid[], 'W', 0);
select pg_temp.mk('10000000-0000-0000-0000-000000000006', array['00000000-0000-0000-0000-000000000001']::uuid[], 'V', 0);
select pg_temp.mk('10000000-0000-0000-0000-000000000007', array['00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003']::uuid[], 'N', 0);
select tests.as_postgres();
update public.outfit_versions set kind = 'published', published_at = now() where outfit in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000007');
update public.outfit_versions set preview_asset = '40000000-0000-0000-0000-000000000004' where outfit = '10000000-0000-0000-0000-000000000002' and kind = 'published';
update public.outfit_versions set preview_asset = '40000000-0000-0000-0000-000000000005' where outfit = '10000000-0000-0000-0000-000000000003' and kind = 'published';
update public.usage set item_count = 3, stored_bytes = 3 * 1200 + 2 * 800, outfit_count = 5 where user_id = :'a'::uuid;
update public.global_capacity set stored_items = stored_items + 3, stored_bytes = stored_bytes + 3 * 1200 + 2 * 800;
select tests.as_user(:'a'::uuid);
select pg_temp.mk('10000000-0000-0000-0000-000000000001', array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'X', 1);
select pg_temp.mk('10000000-0000-0000-0000-000000000003', array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003']::uuid[], 'Z', 1);
select pg_temp.mk('10000000-0000-0000-0000-000000000004', array['00000000-0000-0000-0000-000000000001']::uuid[], 'U', 1);
select tests.as_postgres();
update public.clothing_items set archived_at = now() where id = '00000000-0000-0000-0000-000000000001';
select stored_items as gi0, stored_bytes as gb0 from public.global_capacity \gset
select tests.as_user(:'a'::uuid);

-- ---- impact preview
select public.deletion_impact('00000000-0000-0000-0000-000000000001') as imp \gset
select is(jsonb_array_length((:'imp'::jsonb)->'outfits'), 6, 'six outfits use the dress (not the one without it)');
select is((:'imp'::jsonb)->'links', '[]'::jsonb, 'there are no sharing links to list yet');
select is((select o->>'outcome' from jsonb_array_elements((:'imp'::jsonb)->'outfits') o where o->>'id' = '10000000-0000-0000-0000-000000000002'), 'delete_outfit', 'an outfit that would be empty is listed for deletion');
select is((select o->>'outcome' from jsonb_array_elements((:'imp'::jsonb)->'outfits') o where o->>'id' = '10000000-0000-0000-0000-000000000003'), 'remove_publication', 'an emptied publication with a draft that keeps layers: the publication goes, the draft stays');
select is((select o->>'outcome' from jsonb_array_elements((:'imp'::jsonb)->'outfits') o where o->>'id' = '10000000-0000-0000-0000-000000000004'), 'discard_draft', 'an emptied draft beside a publication is discarded');
select is((select o->>'outcome' from jsonb_array_elements((:'imp'::jsonb)->'outfits') o where o->>'id' = '10000000-0000-0000-0000-000000000001'), 'remove_layers', 'other outfits only lose layers');
select is((select o->>'outcome' from jsonb_array_elements((:'imp'::jsonb)->'outfits') o where o->>'id' = '10000000-0000-0000-0000-000000000006'), 'delete_outfit', 'a draft-only outfit with only the dress is deleted');
select is((select (o->'draft'->>'remaining')::int from jsonb_array_elements((:'imp'::jsonb)->'outfits') o where o->>'id' = '10000000-0000-0000-0000-000000000005'), 1, 'the preview says how many layers remain');
select throws_ok($$select public.deletion_impact(gen_random_uuid())$$, 'P0001', 'not_found', 'an unknown garment has no impact');
select throws_ok($$select public.purge_item('00000000-0000-0000-0000-000000000002', '{}'::jsonb, gen_random_uuid())$$, 'P0001', 'not_archived', 'an active garment cannot be purged');
select tests.as_user(:'b'::uuid);
select throws_ok($$select public.deletion_impact('00000000-0000-0000-0000-000000000001')$$, 'P0001', 'not_found', 'another member cannot see the impact');
select throws_ok($$select public.purge_item('00000000-0000-0000-0000-000000000001', '{}'::jsonb, gen_random_uuid())$$, 'P0001', 'not_found', 'nor purge');
select tests.as_user(:'a'::uuid);

-- ---- a change after the preview stops the purge
select public.save_draft('10000000-0000-0000-0000-000000000005', gen_random_uuid(), 1, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003']::uuid[], 'W')) as w2 \gset
select throws_ok(format($q$select public.purge_item(%L, %L::jsonb, gen_random_uuid())$q$, '00000000-0000-0000-0000-000000000001', :'imp'), 'P0001', 'impact_changed', 'an outfit saved after the preview refuses the purge');
select is((select count(*)::int from public.clothing_items where id = '00000000-0000-0000-0000-000000000001'), 1, 'and nothing was removed');
select is((select count(*)::int from public.outfits where id = '10000000-0000-0000-0000-000000000002'), 1, 'including the outfit that would have gone');

-- ---- confirm with a fresh preview
select public.deletion_impact('00000000-0000-0000-0000-000000000001') as imp2 \gset
select public.purge_item('00000000-0000-0000-0000-000000000001', :'imp2'::jsonb, '70000000-0000-0000-0000-000000000001') as res \gset
select is((:'res'::jsonb->'removedOutfits')::text, jsonb_build_array('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006')::text, 'exactly the emptied outfits were deleted');
select is(jsonb_array_length(:'res'::jsonb->'changedOutfits'), 4, 'the others were changed');
select is((select count(*)::int from public.clothing_items where id = '00000000-0000-0000-0000-000000000001'), 0, 'the garment is gone');
select is((select count(*)::int from public.outfit_items where clothing_id = '00000000-0000-0000-0000-000000000001'), 0, 'no layer refers to it');
select is((select count(*)::int from public.outfits where owner = :'a'::uuid), 5, 'five outfits remain (X, Z, U, W, N)');
select is((select string_agg(clothing_id::text || ':' || z, ',' order by z) from public.outfit_items i join public.outfit_versions v on v.id = i.version where v.outfit = '10000000-0000-0000-0000-000000000001' and v.kind = 'published'),
  '00000000-0000-0000-0000-000000000002' || ':0,' || '00000000-0000-0000-0000-000000000003' || ':1', 'the publication of X keeps its other layers with contiguous stacking');
select is((select string_agg(clothing_id::text || ':' || z, ',' order by z) from public.outfit_items i join public.outfit_versions v on v.id = i.version where v.outfit = '10000000-0000-0000-0000-000000000005' and v.kind = 'draft'),
  '00000000-0000-0000-0000-000000000002' || ':0,' || '00000000-0000-0000-0000-000000000003' || ':1', 'a draft closes up the stacking too');
select is((select count(*)::int from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000003' and kind = 'published'), 0, 'Z lost its publication');
select is((select string_agg(clothing_id::text, ',') from public.outfit_items i join public.outfit_versions v on v.id = i.version where v.outfit = '10000000-0000-0000-0000-000000000003' and v.kind = 'draft'), '00000000-0000-0000-0000-000000000003'::text, 'and kept its draft with the remaining layer');
select is((select count(*)::int from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000004' and kind = 'draft'), 0, 'U lost its draft');
select is((select count(*)::int from public.outfit_versions where outfit = '10000000-0000-0000-0000-000000000004' and kind = 'published'), 1, 'and kept its publication');
select is((select revision from public.outfits where id = '10000000-0000-0000-0000-000000000001'), 3, 'a changed outfit moves to a new revision, so an open editor is told');
select is((select revision from public.outfits where id = '10000000-0000-0000-0000-000000000007'), 1, 'an outfit without the dress is untouched');
select is((select state from public.image_assets where id = '40000000-0000-0000-0000-000000000001'), 'pending_delete', 'the garment image waits for confirmed deletion');
select is((select state from public.image_assets where id = '40000000-0000-0000-0000-000000000004'), 'pending_delete', 'a deleted outfit''s preview is retired');
select is((select state from public.image_assets where id = '40000000-0000-0000-0000-000000000005'), 'pending_delete', 'and so is the preview of a removed publication');
select is((select item_count from public.usage where user_id = :'a'::uuid), 2, 'the item count drops');
select is((select stored_bytes from public.usage where user_id = :'a'::uuid), 2 * 1200::bigint, 'the owner is no longer charged for the image or the previews');
select is((select outfit_count from public.usage where user_id = :'a'::uuid), 3, 'published outfits are counted again (X, U, N)');
select tests.as_postgres();
select is((select stored_items - :gi0 from public.global_capacity), -1, 'the shared item slot is freed');
select is((select stored_bytes - :gb0 from public.global_capacity), 0::bigint, 'shared bytes stay charged until deletion is confirmed');

select tests.as_user(:'a'::uuid);
-- ---- replay and later refusal
select is((public.purge_item('00000000-0000-0000-0000-000000000001', :'imp2'::jsonb, '70000000-0000-0000-0000-000000000001'))::text, (:'res'::jsonb)::text, 'a repeated request returns the first answer');
select throws_ok(format($q$select public.purge_item(%L, %L::jsonb, gen_random_uuid())$q$, '00000000-0000-0000-0000-000000000001', :'imp2'), 'P0001', 'not_found', 'a garment that is gone cannot be purged again');
select throws_ok(format($q$select public.purge_item(%L, %L::jsonb, '70000000-0000-0000-0000-000000000001')$q$, '00000000-0000-0000-0000-000000000002', :'imp2'), 'P0001', 'operation_conflict', 'an operation key belongs to one garment');

select * from finish();
rollback;
