begin;
select plan(6);

select has_table('public', 'app_meta', 'app_meta exists');
select ok((select relrowsecurity from pg_class where oid = 'public.app_meta'::regclass), 'RLS enabled');
select is((select value from public.app_meta where key = 'schema_version'), 'phase-1-baseline', 'seed present');

set local role anon;
select is((select count(*)::int from public.app_meta), 1, 'anon can read');
select throws_ok($$insert into public.app_meta values ('x','y')$$, '42501', null, 'anon cannot insert');

set local role authenticated;
select throws_ok($$update public.app_meta set value = 'z'$$, '42501', null, 'authenticated cannot update');

select * from finish();
rollback;
