begin;
select plan(11);

select tests.create_user('ar-a@example.test') as a \gset
insert into public.allowlist (email_normalized) values ('ar-a@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_postgres();
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
insert into public.clothing_items (id, owner, category_id, name) values ('00000000-0000-0000-0000-000000000001', :'a', :'cat', 'Dress'), ('00000000-0000-0000-0000-000000000002', :'a', :'cat', 'Shirt');
select format($f$
create function pg_temp.doc(ids uuid[], title text) returns jsonb language sql as $$
  select jsonb_build_object('composition', jsonb_build_object('schemaVersion', 1, 'aspectRatio', '4:5', 'background', null, 'items',
      (select jsonb_agg(jsonb_build_object('clothingId', g, 'centerX', 0.2 + n / 10.0, 'centerY', 0.5, 'width', 0.5, 'height', 0.5, 'rotation', n * 7, 'flipX', n = 2, 'zIndex', n - 1) order by n)
       from unnest(ids) with ordinality t(g, n))),
    'meta', jsonb_build_object('title', title, 'seasons', '[]'::jsonb, 'favorite', false, 'tagIds', '[]'::jsonb))
$$
$f$) \gexec

-- a garment used by a published outfit
select tests.as_user(:'a'::uuid);
select public.save_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 0, pg_temp.doc(array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'Look'));
select tests.as_postgres();
update public.outfit_versions set kind = 'published', published_at = now() where outfit = '10000000-0000-0000-0000-000000000001';
select tests.as_user(:'a'::uuid);
select public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->'composition' as before \gset

-- archive it
select public.bulk_update(array['00000000-0000-0000-0000-000000000001']::uuid[], '{"archived": true}'::jsonb);
select is((select archived_at is not null from public.clothing_items where id = '00000000-0000-0000-0000-000000000001'), true, 'the garment is archived');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->'composition', :'before'::jsonb, 'the outfit still holds it, unchanged, while it is archived');
select is((select archived from public.garments_for(array['00000000-0000-0000-0000-000000000001']::uuid[])), true, 'and shows it as archived (the badge)');
select throws_ok($$select public.save_draft('10000000-0000-0000-0000-000000000002', gen_random_uuid(), 0, public.get_outfit('10000000-0000-0000-0000-000000000001')->'published')$$, 'P0001', 'archived_garment', 'an archived garment cannot be placed in a new outfit');

-- restore it
select public.bulk_update(array['00000000-0000-0000-0000-000000000001']::uuid[], '{"archived": false}'::jsonb);
select is((select archived_at is null from public.clothing_items where id = '00000000-0000-0000-0000-000000000001'), true, 'the garment is restored');
select is((select count(*)::int from public.clothing_items where id = '00000000-0000-0000-0000-000000000001'), 1, 'with the same id');
select is(public.get_outfit('10000000-0000-0000-0000-000000000001')->'published'->'composition', :'before'::jsonb, 'every link and placement is as before');
select is((select archived from public.garments_for(array['00000000-0000-0000-0000-000000000001']::uuid[])), false, 'the badge is gone');
select lives_ok($$select public.save_draft('10000000-0000-0000-0000-000000000002', gen_random_uuid(), 0, public.get_outfit('10000000-0000-0000-0000-000000000001')->'published')$$, 'it can be placed in a new outfit again');
select is((select count(*)::int from public.outfit_items i join public.outfit_versions v on v.id = i.version where i.clothing_id = '00000000-0000-0000-0000-000000000001'), 2, 'and is used by both outfits (the published one and the new draft)');
select is((select revision from public.outfits where id = '10000000-0000-0000-0000-000000000001'), 1, 'archiving and restoring did not touch the outfit');

select * from finish();
rollback;
