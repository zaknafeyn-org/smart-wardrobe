begin;
select plan(9);

select tests.create_user('sg-a@example.test') as a \gset
select tests.create_user('sg-b@example.test') as b \gset
insert into public.allowlist (email_normalized) values ('sg-a@example.test'), ('sg-b@example.test');
select tests.as_user(:'a'::uuid); select public.activate();
select tests.as_user(:'b'::uuid); select public.activate();
select tests.as_postgres();
select id as cat from public.categories where owner = :'a'::uuid and seed_key = 'tops' \gset
select id as cat2 from public.categories where owner = :'a'::uuid and seed_key = 'bottoms' \gset
select id as catb from public.categories where owner = :'b'::uuid and seed_key = 'tops' \gset
insert into public.tags (owner, label) values (:'a', 'Work'), (:'a', 'Party'), (:'a', 'Rare'), (:'b', 'Theirs');
select id as t_work from public.tags where owner = :'a'::uuid and label = 'Work' \gset
select id as t_party from public.tags where owner = :'a'::uuid and label = 'Party' \gset
select id as t_rare from public.tags where owner = :'a'::uuid and label = 'Rare' \gset
select id as t_theirs from public.tags where owner = :'b'::uuid \gset
insert into public.clothing_items (id, owner, category_id, brand) values
 ('00000000-0000-0000-0000-000000000001', :'a', :'cat', 'Acme'), ('00000000-0000-0000-0000-000000000002', :'a', :'cat', 'Acme'),
 ('00000000-0000-0000-0000-000000000003', :'a', :'cat', 'Zed'), ('00000000-0000-0000-0000-000000000004', :'a', :'cat2', 'Bottomco'),
 ('00000000-0000-0000-0000-000000000005', :'a', :'cat', null), ('00000000-0000-0000-0000-0000000000b1', :'b', :'catb', 'Acme');
update public.clothing_items set archived_at = now() where id = '00000000-0000-0000-0000-000000000003';
insert into public.clothing_tags (owner, item_id, tag_id) values
 (:'a', '00000000-0000-0000-0000-000000000001', :'t_work'), (:'a', '00000000-0000-0000-0000-000000000002', :'t_work'),
 (:'a', '00000000-0000-0000-0000-000000000001', :'t_party'), (:'a', '00000000-0000-0000-0000-000000000003', :'t_rare'),
 (:'a', '00000000-0000-0000-0000-000000000004', :'t_rare'), (:'b', '00000000-0000-0000-0000-0000000000b1', :'t_theirs');

select tests.as_user(:'a'::uuid);
select is((select array_agg(ref order by uses desc, ref) from public.suggest_for_category(:'cat') where kind = 'tag'), array[:'t_work', :'t_party'], 'tags ranked by use within the category; archived and other categories ignored');
select is((select uses from public.suggest_for_category(:'cat') where kind = 'tag' and ref = :'t_work'), 2::bigint, 'the use count is the number of items');
select is((select array_agg(ref order by uses desc) from public.suggest_for_category(:'cat') where kind = 'brand'), array['Acme'], 'brands from active items of the category only (no nulls, no archived, no other category)');
select is((select count(*)::int from public.suggest_for_category(:'cat', 1) where kind = 'tag'), 1, 'the limit applies per kind');
select is((select count(*)::int from public.suggest_for_category(gen_random_uuid())), 0, 'unknown category: nothing');
select tests.as_user(:'b'::uuid);
select is((select count(*)::int from public.suggest_for_category(:'cat')), 0, 'another owner sees none of these suggestions');
select is((select array_agg(ref) from public.suggest_for_category(:'catb') where kind = 'brand'), array['Acme'], 'and only their own');
select tests.as_anon();
select throws_ok($$select * from public.suggest_for_category(gen_random_uuid())$$, '42501', null, 'anonymous cannot call it');
select tests.as_postgres();
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'suggest_for_category' and p.prosecdef), 0, 'it is SECURITY INVOKER, so row level security applies');

select * from finish();
rollback;
