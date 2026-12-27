begin;
select plan(65);

select tests.create_user('cl-a@example.test') as a \gset
select tests.create_user('cl-b@example.test') as b \gset
insert into public.allowlist (email_normalized) values ('cl-a@example.test'), ('cl-b@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
select id as cat2 from public.categories where owner = :'a'::uuid and seed_key = 'bottoms' \gset
select id as sub from public.subcategories where owner = :'a'::uuid and seed_key = 'shirts' \gset
select id as catb from public.categories where owner = :'b'::uuid and seed_key = 'tops' \gset
insert into public.tags (owner, label) values (:'a'::uuid, 'Linen'), (:'a'::uuid, 'Wool'), (:'b'::uuid, 'Foreign');
select id as t_linen from public.tags where owner = :'a'::uuid and label = 'Linen' \gset
select id as t_wool from public.tags where owner = :'a'::uuid and label = 'Wool' \gset
select id as t_foreign from public.tags where owner = :'b'::uuid \gset
insert into public.colors (owner, label, hex) values (:'a'::uuid, 'Teal', '#008080');
select id as c_teal from public.colors where owner = :'a'::uuid \gset
insert into public.locations (owner, label) values (:'a'::uuid, 'Closet');
select id as loc from public.locations where owner = :'a'::uuid \gset

-- ---- constraints
select throws_ok(format($$insert into public.clothing_items (owner, category_id, seasons) values (%L, %L, '{monsoon}')$$, :'a', :'cat'), '23514', null, 'unknown season is rejected');
select throws_ok(format($$insert into public.clothing_items (owner, category_id, size) values (%L, %L, '')$$, :'a', :'cat'), '23514', null, 'empty size is rejected');
select throws_ok(format($$insert into public.clothing_items (owner, category_id, location_id) values (%L, %L, %L)$$, :'a', :'cat', gen_random_uuid()), '23503', null, 'unknown location is rejected');

-- Fixture: ids with fixed values so pages and ties are deterministic. i1..i3 tie on created_at.
insert into public.clothing_items (id, owner, category_id, name, created_at, seasons, brand, notes, favorite, size) values
 ('00000000-0000-0000-0000-000000000001', :'a', :'cat', 'Alpha shirt', '2026-01-03 10:00:00.123456+00', '{spring}', 'Acme', 'bought in 100% cotton', true, 'M'),
 ('00000000-0000-0000-0000-000000000002', :'a', :'cat', 'beta tee', '2026-01-03 10:00:00.123456+00', '{summer}', null, 'snake_case note', false, 'L'),
 ('00000000-0000-0000-0000-000000000003', :'a', :'cat', 'Beta tee', '2026-01-03 10:00:00.123456+00', '{winter}', null, 'path c:\temp', false, 'm'),
 ('00000000-0000-0000-0000-000000000004', :'a', :'cat', null, '2026-01-02 10:00:00+00', '{spring,summer}', 'Zed', null, false, null),
 ('00000000-0000-0000-0000-000000000005', :'a', :'cat2', 'Gamma', '2026-01-01 10:00:00.5+00', '{}', null, null, true, 'XL'),
 ('00000000-0000-0000-0000-000000000006', :'a', :'cat', 'Delta', '2026-01-04 10:00:00+00', '{autumn}', null, null, false, null),
 ('00000000-0000-0000-0000-000000000007', :'a', :'cat', 'Epsilon', '2026-01-05 10:00:00+00', '{}', null, null, false, null);
update public.clothing_items set archived_at = now() where id = '00000000-0000-0000-0000-000000000006';
insert into public.clothing_items (id, owner, category_id, name) values ('00000000-0000-0000-0000-0000000000b1', :'b', :'catb', 'Foreign item');
insert into public.clothing_tags (owner, item_id, tag_id) values
 (:'a', '00000000-0000-0000-0000-000000000001', :'t_linen'), (:'a', '00000000-0000-0000-0000-000000000001', :'t_wool'),
 (:'a', '00000000-0000-0000-0000-000000000002', :'t_linen');
insert into public.clothing_colors (owner, item_id, palette_key) values (:'a', '00000000-0000-0000-0000-000000000001', 'blue'), (:'a', '00000000-0000-0000-0000-000000000003', 'blue');
insert into public.clothing_colors (owner, item_id, color_id) values (:'a', '00000000-0000-0000-0000-000000000002', :'c_teal');
select throws_ok(format($$insert into public.clothing_colors (owner, item_id) values (%L, '00000000-0000-0000-0000-000000000001')$$, :'a'), '23514', null, 'a color must be custom or palette');
select throws_ok(format($$insert into public.clothing_colors (owner, item_id, color_id, palette_key) values (%L, '00000000-0000-0000-0000-000000000001', %L, 'red')$$, :'a', :'c_teal'), '23514', null, 'a color cannot be both');
select throws_ok(format($$insert into public.clothing_colors (owner, item_id, palette_key) values (%L, '00000000-0000-0000-0000-000000000001', 'blue')$$, :'a'), '23505', null, 'a palette color is unique per item');
select throws_ok(format($$insert into public.clothing_tags (owner, item_id, tag_id) values (%L, '00000000-0000-0000-0000-000000000001', %L)$$, :'a', :'t_foreign'), '23503', null, 'a foreign tag cannot be attached');

-- ---- revision trigger
select revision as r0, updated_at as u0 from public.clothing_items where id = '00000000-0000-0000-0000-000000000007' \gset
select pg_sleep(0.01);
update public.clothing_items set favorite = true where id = '00000000-0000-0000-0000-000000000007';
select is((select revision from public.clothing_items where id = '00000000-0000-0000-0000-000000000007'), :r0 + 1, 'any update bumps the revision once');
select ok((select updated_at > :'u0'::timestamptz from public.clothing_items where id = '00000000-0000-0000-0000-000000000007'), 'any update moves updated_at');
update public.clothing_items set favorite = false where id = '00000000-0000-0000-0000-000000000007';

-- ---- location delete keeps the owner
update public.clothing_items set location_id = :'loc' where id = '00000000-0000-0000-0000-000000000005';
delete from public.locations where id = :'loc';
select ok((select location_id is null and owner = :'a'::uuid from public.clothing_items where id = '00000000-0000-0000-0000-000000000005'), 'deleting a location clears only the reference');

-- helper that walks every page for a sort and returns the ids in order
create function pg_temp.walk(p_sort text, p_lim int, p_archived boolean default false) returns uuid[] language plpgsql as $$
declare out uuid[] := '{}'; k text; i uuid; rows record; n int; more boolean := true;
begin
  while more loop
    n := 0;
    for rows in select * from public.list_items(p_archived => p_archived, p_sort => p_sort, p_cursor_key => k, p_cursor_id => i, p_limit => p_lim) loop
      n := n + 1;
      if n <= p_lim then out := out || rows.id; k := rows.cursor_key; i := rows.id; end if;
    end loop;
    more := n > p_lim;
  end loop;
  return out;
end $$;
grant execute on function pg_temp.walk(text, int, boolean) to authenticated;

select tests.as_user(:'a'::uuid);
-- ---- list: views and filters
select is((select count(*)::int from public.list_items()), 6, 'active view hides archived');
select is((select count(*)::int from public.list_items(p_archived => true)), 1, 'archive is a separate view');
select is((select count(*)::int from public.list_items(p_archived => null)), 7, 'null shows both');
select is((select array_agg(id order by id) from public.list_items(p_seasons => array['spring','summer'], p_palette => array['blue'], p_color_ids => array[:'c_teal'::uuid])),
  array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002']::uuid[], 'spring-or-summer AND blue-or-teal: either season, either color, both groups required');
select is((select count(*)::int from public.list_items(p_palette => array['blue'])), 2, 'palette color filter');
select is((select count(*)::int from public.list_items(p_color_ids => array[:'c_teal'::uuid])), 1, 'custom color filter');
select is((select count(*)::int from public.list_items(p_tag_ids => array[:'t_linen'::uuid, :'t_wool'::uuid])), 2, 'tags are OR within the group');
select is((select count(*)::int from public.list_items(p_tag_ids => array[:'t_linen'::uuid], p_seasons => array['summer'])), 1, 'groups combine with AND');
select is((select count(*)::int from public.list_items(p_sizes => array['m'])), 2, 'size filter ignores case');
select is((select count(*)::int from public.list_items(p_favorite => true)), 2, 'favorite filter');
select is((select count(*)::int from public.list_items(p_category => :'cat2'::uuid)), 1, 'category filter');
select is((select count(*)::int from public.list_items(p_category => :'cat'::uuid, p_subcategory => :'sub'::uuid)), 0, 'child filter matches only that child');
select is((select count(*)::int from public.list_items(p_seasons => array['winter'])), 1, 'unspecified seasons never match a season filter');
-- ---- search escaping
select is((select count(*)::int from public.list_items(p_search => '%')), 1, 'a literal percent matches only the item containing one');
select is((select count(*)::int from public.list_items(p_search => '_')), 1, 'a literal underscore is not a wildcard');
select is((select count(*)::int from public.list_items(p_search => '\')), 1, 'a literal backslash is not an escape');
select is((select count(*)::int from public.list_items(p_search => 'ALPHA')), 1, 'search ignores case');
select is((select count(*)::int from public.list_items(p_search => 'linen')), 2, 'search covers tag labels');
select is((select count(*)::int from public.list_items(p_search => 'acme')), 1, 'search covers brand');
select is((select count(*)::int from public.list_items(p_search => 'snake')), 1, 'search covers notes');
select is((select count(*)::int from public.list_items(p_search => '  ')), 6, 'blank search is no filter');
select throws_ok($$select * from public.list_items(p_sort => 'name; drop table x')$$, 'P0001', 'invalid_sort', 'unknown sort is refused, never interpolated');

-- ---- paging walks equal one full query, no gaps or duplicates (with deliberate created_at ties)
select is(pg_temp.walk('created_desc', 2), (select array_agg(id order by created_at desc, id desc) from public.clothing_items where archived_at is null and owner = :'a'::uuid), 'created walk, pages of 2');
select is(pg_temp.walk('created_desc', 1), pg_temp.walk('created_desc', 100), 'created walk is independent of page size');
select is(pg_temp.walk('updated_desc', 2), (select array_agg(id order by updated_at desc, id desc) from public.clothing_items where archived_at is null and owner = :'a'::uuid), 'updated walk');
select is(pg_temp.walk('name_asc', 2), (select array_agg(id order by name_sort asc, id asc) from public.clothing_items where archived_at is null and owner = :'a'::uuid), 'name ascending walk across case-equal names');
select is(pg_temp.walk('name_desc', 3), (select array_agg(id order by name_sort desc, id desc) from public.clothing_items where archived_at is null and owner = :'a'::uuid), 'name descending walk');
select is(pg_temp.walk('created_desc', 1, true), array['00000000-0000-0000-0000-000000000006']::uuid[], 'archive view pages too');
select is((select cursor_key from public.list_items(p_sort => 'created_desc', p_limit => 1, p_id => '00000000-0000-0000-0000-000000000001')), '2026-01-03 10:00:00.123456+00', 'cursor keeps microseconds');
select is((select count(*)::int from public.list_items(p_limit => 2)), 3, 'asks for limit plus one to detect more');
select is((select count(*)::int from public.list_items(p_limit => 1000)), 6, 'limit is clamped');

-- ---- edit
select is((select public.update_item('00000000-0000-0000-0000-000000000002', 1, jsonb_build_object('name', '  Renamed  ', 'seasons', jsonb_build_array('autumn'), 'tag_ids', jsonb_build_array(:'t_wool'), 'color_ids', jsonb_build_array(), 'palette_keys', jsonb_build_array('red', 'green'), 'favorite', true))), 2, 'edit returns the new revision');
select is((select name from public.clothing_items where id = '00000000-0000-0000-0000-000000000002'), 'Renamed', 'name is trimmed');
select is((select array_agg(tag_id) from public.clothing_tags where item_id = '00000000-0000-0000-0000-000000000002'), array[:'t_wool'::uuid], 'tags are replaced');
select is((select array_agg(palette_key order by palette_key) from public.clothing_colors where item_id = '00000000-0000-0000-0000-000000000002'), array['green', 'red'], 'colors are replaced (custom removed, palette set)');
select throws_ok($$select public.update_item('00000000-0000-0000-0000-000000000002', 1, '{"name":"late"}')$$, 'P0001', 'stale', 'a stale revision is refused');
select is((select name from public.clothing_items where id = '00000000-0000-0000-0000-000000000002'), 'Renamed', 'a stale edit changed nothing');
select throws_ok(format($$select public.update_item('00000000-0000-0000-0000-000000000002', 2, jsonb_build_object('name', 'half', 'tag_ids', jsonb_build_array(%L)))$$, :'t_foreign'), '23503', null, 'a foreign tag fails the whole edit');
select is((select name from public.clothing_items where id = '00000000-0000-0000-0000-000000000002'), 'Renamed', 'a failed edit leaves the item unchanged');
select is((select array_agg(tag_id) from public.clothing_tags where item_id = '00000000-0000-0000-0000-000000000002'), array[:'t_wool'::uuid], 'a failed edit leaves tags unchanged');

select tests.as_user(:'b'::uuid);
select is((select count(*)::int from public.list_items()), 1, 'another member lists only their own items');
select throws_ok($$select public.update_item('00000000-0000-0000-0000-000000000001', 1, '{"name":"x"}')$$, 'P0001', 'not_found', 'cannot edit a foreign item');
select throws_ok($$select public.bulk_update(array['00000000-0000-0000-0000-000000000001'::uuid], '{"favorite":true}')$$, 'P0001', 'not_found', 'cannot bulk-edit a foreign item');
select tests.as_anon();
select throws_ok($$select * from public.list_items()$$, '42501', null, 'anonymous cannot list');

-- ---- bulk
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.bulk_update(array['00000000-0000-0000-0000-000000000001'::uuid, %L::uuid], '{"favorite":true}')$$, '00000000-0000-0000-0000-0000000000b1'), 'P0001', 'not_found', 'a foreign id rejects the whole request');
select is((select favorite from public.clothing_items where id = '00000000-0000-0000-0000-000000000001'), true, 'fixture still favorite');
select tests.as_postgres();
update public.clothing_items set favorite = false where id = '00000000-0000-0000-0000-000000000001';
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.bulk_update(array['00000000-0000-0000-0000-000000000001'::uuid, %L::uuid], '{"favorite":true}')$$, '00000000-0000-0000-0000-0000000000b1'), 'P0001', 'not_found', 'rejected again');
select is((select favorite from public.clothing_items where id = '00000000-0000-0000-0000-000000000001'), false, 'a rejected bulk changed none of the owned rows');
select is(public.bulk_update(array['00000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000003'::uuid], jsonb_build_object('remove_tag_ids', jsonb_build_array(:'t_linen'))), 2, 'duplicates in the selection count once');
select is((select array_agg(tag_id) from public.clothing_tags where item_id = '00000000-0000-0000-0000-000000000001'), array[:'t_wool'::uuid], 'removing one tag leaves the others');
select is((select count(*)::int from public.clothing_tags where item_id = '00000000-0000-0000-0000-000000000002'), 1, 'unselected items keep their tags');
select public.bulk_update(array['00000000-0000-0000-0000-000000000003'::uuid], jsonb_build_object('archived', true));
select is((select archived_at is not null from public.clothing_items where id = '00000000-0000-0000-0000-000000000003'), true, 'bulk archive');
select public.bulk_update(array['00000000-0000-0000-0000-000000000003'::uuid], jsonb_build_object('archived', false));
select is((select archived_at is null from public.clothing_items where id = '00000000-0000-0000-0000-000000000003'), true, 'bulk restore');
select throws_ok(format($$select public.bulk_update(array['00000000-0000-0000-0000-000000000003'::uuid], jsonb_build_object('category_id', %L, 'subcategory_id', %L))$$, :'cat2', :'sub'), '23503', null, 'a category change with a mismatched child fails');
select throws_ok($$select public.bulk_update(array[]::uuid[], '{}')$$, 'P0001', 'invalid_selection', 'an empty selection is invalid');

select * from finish();
rollback;
