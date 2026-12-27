-- Synthetic local test identities (no real addresses). Committed on purpose so later files can use them;
-- `supabase db reset` removes it. Never ship to production.
drop schema if exists tests cascade;
create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.create_user(mail text, confirmed boolean default true) returns uuid
language plpgsql as $$
declare uid uuid := gen_random_uuid();
begin
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (uid, 'authenticated', 'authenticated', mail, case when confirmed then now() end,
          '{"provider":"google","providers":["google"]}', '{}', now(), now());
  return uid;
end $$;

create function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create function tests.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;

create function tests.as_postgres() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on all functions in schema tests to anon, authenticated;

begin;
select plan(1);
select pass('test helpers installed');
select * from finish();
commit;
