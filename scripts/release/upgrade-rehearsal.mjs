// Fresh install versus upgrade: an older schema holding data gets every later migration and must equal a fresh install.
// Local stack only. Usage: node scripts/release/upgrade-rehearsal.mjs [--from=<migration version>]
import { readdirSync } from 'node:fs'
import { check, dump, sql, sqlFile, status, supabase } from './local-stack.mjs'

const from = (process.argv.find((a) => a.startsWith('--from=')) ?? '--from=20270103000000').slice(7)
const versions = readdirSync('supabase/migrations')
  .filter((f) => f.endsWith('.sql'))
  .map((f) => f.split('_')[0])
  .sort()
status()
check(versions.includes(from), `the previous release version ${from} is a known migration`)
check(from !== versions.at(-1), 'there is at least one migration after the previous release')

const schema = () =>
  dump(['--schema-only', '--no-owner', '--no-privileges', '-n', 'public', '-n', 'private'])
    .split('\n')
    .filter((l) => !/^(--|SET |SELECT pg_catalog|\\)/.test(l) && l.trim() !== '')
    .join('\n')
const applied = () => sql('select count(*) from supabase_migrations.schema_migrations')

console.log('Fresh install')
supabase('db', 'reset')
const freshSchema = schema()
check(
  freshSchema.length > 20000 && /CREATE TABLE public\.clothing_items/.test(freshSchema),
  `the schema dump is real (${freshSchema.length} characters)`,
)
check(Number(applied()) === versions.length, `all ${versions.length} migrations applied on a fresh install`)

console.log(`Upgrade from ${from}`)
supabase('db', 'reset', '--version', from)
const before = Number(applied())
check(before < versions.length, `the older schema has ${before} migrations`)
sqlFile(`
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('11111111-1111-1111-1111-111111111111','authenticated','authenticated','rehearsal@example.test',now(),'{"provider":"google","providers":["google"]}','{}',now(),now());
insert into public.allowlist (email_normalized) values ('rehearsal@example.test');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
set role authenticated;
select public.activate();
reset role;
insert into public.categories (owner, label) values ('11111111-1111-1111-1111-111111111111', 'Rehearsal custom');
`)
const digest = () =>
  sql(`select md5(string_agg(t, '|' order by t)) from (
         select 'm:' || user_id::text as t from public.memberships
         union all select 'c:' || id::text || coalesce(seed_key,'') || coalesce(label,'') from public.categories
         union all select 's:' || id::text || coalesce(seed_key,'') from public.subcategories) x`)
const rows = () =>
  sql("select (select count(*) from public.memberships) || ',' || (select count(*) from public.categories)")
const d1 = digest()
const r1 = rows()
check(Number(r1.split(',')[1]) >= 11, `seeded data present before the upgrade (${r1} memberships,categories)`)

supabase('migration', 'up')
check(Number(applied()) === versions.length, 'every later migration was applied')
check(digest() === d1, 'rows are identical after the upgrade')
check(rows() === r1, 'row counts are unchanged')
check(schema() === freshSchema, 'the upgraded schema equals a fresh install')

console.log('Restoring a clean database')
supabase('db', 'reset')
console.log('Upgrade rehearsal passed.')
