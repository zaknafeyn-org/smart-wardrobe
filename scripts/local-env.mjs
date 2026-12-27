// Run a command with VITE_SUPABASE_* populated from the LOCAL Supabase stack. Never touches production.
import { execFileSync, spawnSync } from 'node:child_process'
const st = JSON.parse(
  execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
)
const url = st.API_URL
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url))
  throw new Error(`refusing non-local Supabase URL: ${url}`)
const env = {
  ...process.env,
  VITE_SUPABASE_URL: url,
  VITE_SUPABASE_PUBLISHABLE_KEY: st.PUBLISHABLE_KEY,
  SUPABASE_DB_URL: st.DB_URL,
} // DB_URL: local test fixtures only
const [cmd, ...args] = process.argv.slice(2)
process.exit(spawnSync(cmd, args, { stdio: 'inherit', env }).status ?? 1)
