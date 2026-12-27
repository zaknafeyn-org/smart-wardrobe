begin;
select plan(63);

select tests.create_user('tx-a@example.test') as a \gset
select tests.create_user('tx-b@example.test') as b \gset
select tests.create_user('tx-c@example.test') as c \gset
insert into public.allowlist (email_normalized) values ('tx-a@example.test'), ('tx-b@example.test'), ('tx-c@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();

-- ---- seeding
select is((select count(*)::int from public.categories where owner = :'a'::uuid), 10, 'ten seeded parents');
select is((select count(*)::int from public.subcategories where owner = :'a'::uuid), 41, 'forty-one seeded children');
select is((select array_agg(rank order by rank) from public.categories where owner = :'a'::uuid), (select array_agg(g) from generate_series(0, 9) g), 'parent ranks are 0..9');
select is((select count(*)::int from public.subcategories s join public.categories c on c.id = s.parent_id and c.owner = s.owner where c.seed_key = 'tops' and c.owner = :'a'::uuid), 5, 'Tops has five children');
select ok((select bool_and(label is null) from public.categories where owner = :'a'::uuid), 'defaults carry no stored label');
select ok((select taxonomy_seeded_at is not null from public.memberships where user_id = :'a'::uuid), 'seed recorded');
select is((select count(*)::int from public.categories where owner = :'c'::uuid), 0, 'a non-member is not seeded');

-- ---- seed once: removed defaults stay removed
select tests.as_user(:'a'::uuid);
select public.delete_category((select id from public.categories where seed_key = 'jewelry'));
select public.activate(); -- replay
select tests.as_postgres();
select private.seed_taxonomy(:'a'::uuid);
select is((select count(*)::int from public.categories where owner = :'a'::uuid), 9, 'removed default is not reseeded by replay or direct seed');
select is((select count(*)::int from public.subcategories where owner = :'a'::uuid), 37, 'its children are gone too');
select is((select array_agg(rank order by rank) from public.categories where owner = :'a'::uuid), (select array_agg(g) from generate_series(0, 8) g), 'ranks renumbered densely after removal');

-- ---- isolation
select tests.as_user(:'a'::uuid);
select is((select count(*)::int from public.categories), 9, 'A sees only own categories');
select is((select count(*)::int from public.categories where owner = :'b'::uuid), 0, 'A cannot see B''s categories');
select throws_ok(format($$insert into public.categories (owner, label) values (%L, 'Hacked')$$, :'b'), '42501', null, 'cannot insert into another owner''s taxonomy');
select throws_ok($$delete from public.categories$$, '42501', null, 'no direct delete of categories');
select throws_ok($$update public.categories set rank = 99$$, '42501', null, 'rank is not client-writable');
select throws_ok($$update public.categories set seed_key = 'x_y'$$, '42501', null, 'seed key is not client-writable');
select throws_ok($$insert into public.clothing_items (owner, category_id) values (auth.uid(), gen_random_uuid())$$, '42501', null, 'clients cannot write items yet');
with u as (update public.categories set label = 'Hijack' where owner = :'b'::uuid returning 1) select is((select count(*)::int from u), 0, 'cannot rename another owner''s category');
select tests.as_anon();
select throws_ok($$select * from public.categories$$, '42501', null, 'anonymous has no access');
select tests.as_user(:'c'::uuid);
select is((select count(*)::int from public.categories), 0, 'pending identity sees nothing');
select throws_ok($$select public.reorder_categories('{}')$$, '42501', 'forbidden', 'pending identity cannot call functions');

-- ---- sibling names
select tests.as_user(:'a'::uuid);
insert into public.categories (owner, label) values (auth.uid(), 'Capes');
select throws_ok($$insert into public.categories (owner, label) values (auth.uid(), 'capes')$$, '23505', null, 'duplicate by case rejected');
select throws_ok($$insert into public.categories (owner, label) values (auth.uid(), 'Capes ')$$, '23514', null, 'untrimmed name rejected');
select throws_ok($$insert into public.categories (owner, label) values (auth.uid(), '')$$, '23514', null, 'empty name rejected');
insert into public.categories (owner, label) values (auth.uid(), 'Hats  and   caps');
select throws_ok($$insert into public.categories (owner, label) values (auth.uid(), 'hats and caps')$$, '23505', null, 'extra inner spaces normalize');
select throws_ok($$update public.categories set label = 'Capes' where label = 'Hats  and   caps'$$, '23505', null, 'rename into a clash rejected');
select lives_ok($$update public.categories set label = 'Renamed Tops' where seed_key = 'tops'$$, 'seeded category can be renamed');
select lives_ok($$update public.categories set label = null where seed_key = 'tops'$$, 'and reset to the translated default');
select throws_ok($$update public.categories set label = null where label = 'Capes'$$, '23514', null, 'a custom category cannot lose its only name');
select tests.as_postgres();
select is((select rank from public.categories where label = 'Capes' and owner = :'a'::uuid), 9, 'new category appended at the end');
select tests.as_user(:'a'::uuid);
insert into public.subcategories (owner, parent_id, label) select auth.uid(), id, 'Ponchos' from public.categories where label = 'Capes';
insert into public.subcategories (owner, parent_id, label) select auth.uid(), id, 'Ponchos' from public.categories where seed_key = 'bags';
select throws_ok($$insert into public.subcategories (owner, parent_id, label) select auth.uid(), id, 'PONCHOS' from public.categories where seed_key = 'bags'$$, '23505', null, 'duplicate within one parent rejected, same name under another parent allowed');
select tests.as_postgres();
select id as b_any from public.categories where owner = :'b'::uuid limit 1 \gset
select tests.as_user(:'a'::uuid);
select throws_ok(format($$insert into public.subcategories (owner, parent_id, label) values (auth.uid(), %L, 'Sneaky')$$, :'b_any'), '23503', null, 'cannot attach a child to a foreign parent (composite FK)');

-- ---- reorder
select tests.as_postgres();
select array_agg(id order by rank) as ids from public.categories where owner = :'a'::uuid \gset
select tests.as_user(:'a'::uuid);
select lives_ok(format($$select public.reorder_categories(%L::uuid[])$$, (select '{' || string_agg(x, ',') || '}' from (select x from unnest(string_to_array(trim(both '{}' from :'ids'), ',')) x order by 1 desc) q)), 'full valid order accepted');
select throws_ok(format($$select public.reorder_categories(%L::uuid[])$$, '{' || split_part(trim(both '{}' from :'ids'), ',', 1) || '}'), 'P0001', 'stale_order', 'partial list rejected as stale');
select throws_ok(format($$select public.reorder_categories(%L::uuid[])$$, '{' || trim(both '{}' from :'ids') || ',' || gen_random_uuid() || '}'), 'P0001', 'stale_order', 'unknown id rejected');
select throws_ok(format($$select public.reorder_categories(%L::uuid[])$$, '{' || trim(both '{}' from :'ids') || ',' || trim(both '{}' from :'ids') || '}'), 'P0001', 'stale_order', 'duplicates rejected');
select tests.as_postgres();
select is((select array_agg(rank order by rank) from public.categories where owner = :'a'::uuid), (select array_agg(g) from generate_series(0, 10) g), 'ranks remain dense 0..10 after reorder attempts');
select is((select id from public.categories where owner = :'a'::uuid order by rank limit 1), (select id from public.categories where owner = :'a'::uuid order by id desc limit 1), 'accepted order was applied (descending ids)');
select id as a_bags from public.categories where owner = :'a'::uuid and seed_key = 'bags' \gset
select array_agg(id order by rank desc) as bag_ids from public.subcategories where owner = :'a'::uuid and parent_id = :'a_bags' \gset
select tests.as_user(:'a'::uuid);
select lives_ok(format($$select public.reorder_subcategories(%L, %L::uuid[])$$, :'a_bags', :'bag_ids'), 'children reorder accepted');
select throws_ok(format($$select public.reorder_subcategories(%L, %L::uuid[])$$, :'a_bags', '{' || split_part(trim(both '{}' from :'bag_ids'), ',', 1) || '}'), 'P0001', 'stale_order', 'child partial list rejected');
select tests.as_user(:'b'::uuid);
select throws_ok(format($$select public.reorder_categories(%L::uuid[])$$, '{' || trim(both '{}' from :'ids') || '}'), 'P0001', 'stale_order', 'another owner''s ids cannot be ordered');

-- ---- ownership constraints on items (as the trusted role; clients cannot write items yet)
select tests.as_postgres();
select id as a_tops from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
select id as a_bottoms from public.categories where owner = :'a'::uuid and seed_key = 'bottoms' \gset
select id as a_shirts from public.subcategories where owner = :'a'::uuid and seed_key = 'shirts' \gset
select id as a_jeans from public.subcategories where owner = :'a'::uuid and seed_key = 'jeans' \gset
select id as b_tops from public.categories where owner = :'b'::uuid and seed_key = 'tops' \gset
select lives_ok(format($$insert into public.clothing_items (owner, category_id, subcategory_id) values (%L, %L, %L)$$, :'a', :'a_tops', :'a_shirts'), 'item with matching child accepted');
select lives_ok(format($$insert into public.clothing_items (owner, category_id) values (%L, %L)$$, :'a', :'a_tops'), 'item with parent only accepted');
select throws_ok(format($$insert into public.clothing_items (owner, category_id, subcategory_id) values (%L, %L, %L)$$, :'a', :'a_tops', :'a_jeans'), '23503', null, 'child of another parent rejected');
select throws_ok(format($$insert into public.clothing_items (owner, category_id) values (%L, %L)$$, :'a', :'b_tops'), '23503', null, 'foreign category rejected');
select throws_ok(format($$insert into public.clothing_items (owner, category_id) values (%L, %L)$$, :'b', :'a_tops'), '23503', null, 'foreign category rejected from the other side');
select throws_ok(format($$insert into public.clothing_items (owner, category_id) values (%L, gen_random_uuid())$$, :'a'), '23503', null, 'missing category rejected');

-- ---- removal with reassignment
insert into public.clothing_items (owner, category_id, subcategory_id, archived_at) values (:'a', :'a_tops', :'a_shirts', now());
insert into public.clothing_items (owner, category_id) values (:'a', :'a_tops');
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.delete_category(%L)$$, :'a_tops'), 'P0001', 'destination_required', 'populated category without destination fails');
select tests.as_postgres();
select is((select count(*)::int from public.clothing_items where owner = :'a'::uuid and category_id = :'a_tops'), 4, 'nothing moved on failure');
select ok(exists (select 1 from public.categories where id = :'a_tops'), 'category still exists after failed removal');
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.delete_category(%L, %L)$$, :'a_tops', :'a_tops'), 'P0001', 'invalid_destination', 'destination cannot be the category itself');
select throws_ok(format($$select public.delete_category(%L, %L)$$, :'a_tops', :'b_tops'), 'P0001', 'invalid_destination', 'destination cannot belong to another owner');
select throws_ok(format($$select public.delete_category(%L, %L, %L)$$, :'a_tops', :'a_bottoms', :'a_shirts'), 'P0001', 'invalid_destination', 'destination child must belong to the destination parent');
select is((select public.delete_category(:'a_tops'::uuid, :'a_bottoms'::uuid, :'a_jeans'::uuid)), 4, 'removal with destination reports moved items');
select tests.as_postgres();
select is((select count(*)::int from public.clothing_items where owner = :'a'::uuid and category_id = :'a_bottoms' and subcategory_id = :'a_jeans'), 4, 'active and archived items all moved together');
select is((select count(*)::int from public.clothing_items where owner = :'a'::uuid and archived_at is not null and category_id = :'a_bottoms'), 1, 'the archived item moved too and is still archived');
select is((select count(*)::int from public.categories where id = :'a_tops'), 0, 'category removed');
select is((select count(*)::int from public.subcategories where owner = :'a'::uuid and parent_id = :'a_tops'), 0, 'its children removed');
select is((select min(revision) from public.clothing_items where owner = :'a'::uuid), 2, 'moved items bump revision');

-- child removal: parent-only placement allowed
select tests.as_user(:'a'::uuid);
select throws_ok(format($$select public.delete_subcategory(%L)$$, :'a_jeans'), 'P0001', 'destination_required', 'populated child without destination fails');
select is((select public.delete_subcategory(:'a_jeans'::uuid, :'a_bottoms'::uuid)), 4, 'child removal moves items to the parent');
select tests.as_postgres();
select is((select count(*)::int from public.clothing_items where owner = :'a'::uuid and category_id = :'a_bottoms' and subcategory_id is null), 4, 'items became direct items of the parent');
select tests.as_user(:'a'::uuid);
select is((select public.delete_subcategory((select id from public.subcategories where seed_key = 'shorts' and owner = auth.uid()))), 0, 'an empty child is removed without destination');

select * from finish();
rollback;
