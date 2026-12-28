// Backup, wipe and restore of the database rows and a stored object, compared by digest. Local stack only.
import { createHash } from 'node:crypto'
import { check, dump, sql, sqlFile, status, supabase } from './local-stack.mjs'

const st = status()
const UID = '22222222-2222-2222-2222-222222222222'
const PATH = `${UID}/rehearsal/main.webp`
const bytes = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([1, 2, 3, 4]),
  Buffer.from('WEBP'),
  Buffer.from('rehearsal object bytes'),
])
const sha = (b) => createHash('sha256').update(b).digest('hex')
const api = (path, init = {}) =>
  fetch(`${st.API_URL}/storage/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${st.SERVICE_ROLE_KEY}`,
      apikey: st.SERVICE_ROLE_KEY,
      ...(init.headers ?? {}),
    },
  })
/** `db reset` restarts the API containers: wait until storage answers again. */
const ready = async () => {
  for (let i = 0; i < 60; i++) {
    const ok = await api('/bucket').then(
      (r) => r.ok,
      () => false,
    )
    if (ok) return
    await new Promise((r) => setTimeout(r, 1000))
  }
  throw new Error('storage did not come back after the reset')
}
const put = (b) =>
  api(`/object/wardrobe/${PATH}`, {
    method: 'POST',
    body: b,
    headers: { 'content-type': 'image/webp', 'x-upsert': 'true' },
  })
const digest = () =>
  sql(`select md5(string_agg(t, '|' order by t)) from (
         select 'm:' || user_id::text || role::text as t from public.memberships
         union all select 'c:' || id::text || coalesce(seed_key,'') || coalesce(label,'') from public.categories
         union all select 's:' || id::text || coalesce(seed_key,'') from public.subcategories
         union all select 'u:' || id::text || email from auth.users) x`)

console.log('Seed')
supabase('db', 'reset')
await ready()
sqlFile(`
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('${UID}','authenticated','authenticated','restore@example.test',now(),'{"provider":"google","providers":["google"]}','{}',now(),now());
insert into public.allowlist (email_normalized) values ('restore@example.test');
select set_config('request.jwt.claims', '{"sub":"${UID}","role":"authenticated"}', false);
set role authenticated; select public.activate(); reset role;
insert into public.categories (owner, label) values ('${UID}', 'Restore custom');
`)
check((await put(bytes)).ok, 'a stored object was written')
const before = digest()

console.log('Back up (database rows and object bytes)')
// two dumps: -t would otherwise override -n and skip the public schema
const backup =
  dump(['--data-only', '--disable-triggers', '--no-owner', '-n', 'public']) +
  dump(['--data-only', '--disable-triggers', '--no-owner', '-t', 'auth.users', '-t', 'auth.identities'])
check(
  /COPY public\.memberships/.test(backup) && /COPY auth\.users/.test(backup),
  'the backup carries public and auth rows',
)
check(backup.length > 1000, `the data backup holds ${backup.length} characters`)
const objDown = Buffer.from(
  await (await api(`/object/authenticated/wardrobe/${PATH}`, { headers: {} })).arrayBuffer(),
)
check(sha(objDown) === sha(bytes), 'the object downloads with identical bytes before the wipe')

console.log('Wipe')
supabase('db', 'reset')
await ready()
check(digest() !== before, 'the database no longer holds the seeded rows')
await api(`/object/wardrobe/${PATH}`, { method: 'DELETE' })

console.log('Restore')
// the restore target holds only what the migrations create; the backup carries every row, defaults included
sqlFile(
  `do $$ declare t text; begin
     for t in select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'public' loop
       execute 'truncate ' || t || ' cascade'; end loop; end $$;`,
  { user: 'supabase_admin' },
)
sqlFile(backup, { user: 'supabase_admin' })
check((await put(objDown)).ok, 'the object was restored')
check(digest() === before, 'database rows match the backup by digest')
const back = Buffer.from(await (await api(`/object/authenticated/wardrobe/${PATH}`)).arrayBuffer())
check(sha(back) === sha(bytes), 'the restored object matches by digest')

console.log('Cleaning up')
supabase('db', 'reset')
console.log('Restore rehearsal passed.')
