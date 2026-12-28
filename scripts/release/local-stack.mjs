// Shared helpers for rehearsals. They only ever talk to the local Docker stack and refuse anything else.
import { execFileSync } from 'node:child_process'

export const sh = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...opts })

export function status() {
  const st = JSON.parse(
    sh('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], { stdio: ['ignore', 'pipe', 'ignore'] }),
  )
  if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(st.API_URL))
    throw new Error(`refusing non-local backend: ${st.API_URL}`)
  return st
}
export const dbContainer = () => {
  const name = sh('docker', ['ps', '--format', '{{.Names}}'])
    .split('\n')
    .find((n) => /^supabase_db_/.test(n))
  if (!name) throw new Error('the local database container is not running (pnpm exec supabase start)')
  return name
}
/** Runs SQL as the given database role inside the local database container; returns trimmed tuples-only output. */
export const sql = (query, { user = 'postgres', input } = {}) =>
  sh(
    'docker',
    [
      'exec',
      '-i',
      dbContainer(),
      'psql',
      '-U',
      user,
      '-d',
      'postgres',
      '-At',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      query,
    ],
    { input },
  ).trim()
export const sqlFile = (text, { user = 'postgres' } = {}) =>
  sh(
    'docker',
    ['exec', '-i', dbContainer(), 'psql', '-U', user, '-d', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1'],
    {
      input: text,
    },
  ).trim()
export const dump = (args, user = 'supabase_admin') =>
  sh('docker', ['exec', '-i', dbContainer(), 'pg_dump', '-U', user, '-d', 'postgres', ...args])
export const supabase = (...args) => sh('pnpm', ['exec', 'supabase', ...args])
export const check = (ok, message) => {
  if (!ok) throw new Error(`REHEARSAL FAILED: ${message}`)
  console.log(`  ok  ${message}`)
}
