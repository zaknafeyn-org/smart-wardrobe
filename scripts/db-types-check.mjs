// Regenerate types from the running local database and fail if they differ from the committed file.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
const file = 'packages/database/src/types.generated.ts'
const fresh = execFileSync('pnpm', ['exec', 'supabase', 'gen', 'types', 'typescript', '--local'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
})
if (fresh !== readFileSync(file, 'utf8')) {
  console.error(`${file} is stale. Run: pnpm db:types`)
  process.exit(1)
}
console.log('generated types are up to date')
