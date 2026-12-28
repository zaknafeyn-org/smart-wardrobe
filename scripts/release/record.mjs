// Builds the release record: what is being released, what was proven, how to go back.
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

/** Conventional-commit subjects grouped by type; anything else goes under "other". */
export function changelog(subjects) {
  const groups = { feat: [], fix: [], perf: [], docs: [], test: [], other: [] }
  for (const s of subjects) {
    const m = /^(\w+)(\([^)]*\))?!?: (.+)$/.exec(s)
    const type = m && m[1] in groups ? m[1] : 'other'
    groups[type].push(m ? (m[2] ? `${m[2].slice(1, -1)}: ${m[3]}` : m[3]) : s)
  }
  return Object.fromEntries(Object.entries(groups).filter(([, v]) => v.length))
}

export const ROLLBACK = [
  'Stop risky writes: set the project to maintenance (disable sign-ups) or revoke the web promotion before changing data.',
  'Web: promote the previous deployment (its id is in the previous release record); the service worker updates on next visit.',
  'Functions: redeploy the functions from the previous release commit.',
  'Database: migrations are forward-only. Do not edit applied migrations; write a corrective migration and release it. If data is damaged, restore from the backup reference below after explicit approval.',
  'Verify: sign in, open an item, open a public link, confirm a revoked link stays revoked.',
]

export function buildRecord({ sha, previous, migrations, results, backup, subjects, now = new Date() }) {
  return {
    commit: sha,
    previousRelease: previous || null,
    createdAt: now.toISOString(),
    migrations: { count: migrations.length, latest: migrations.at(-1) ?? null },
    checks: results,
    backupReference: backup || null,
    changelog: changelog(subjects),
    rollback: ROLLBACK,
  }
}

/** A record is complete when it names the commit, a backup, and every check passed. */
export function recordProblems(r) {
  const p = []
  if (!/^[0-9a-f]{40}$/.test(r.commit)) p.push('the commit must be a full 40 character SHA')
  if (!r.backupReference) p.push('an operator backup reference is required')
  if (!Object.keys(r.checks).length) p.push('no check results were recorded')
  for (const [k, v] of Object.entries(r.checks)) if (v !== 'passed') p.push(`check "${k}" is ${v}`)
  return p
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')))
  const sha = git('rev-parse', args.sha ?? 'HEAD')
  const range = args.previous ? `${args.previous}..${sha}` : sha
  const subjects = git('log', '--format=%s', range).split('\n').filter(Boolean)
  const migrations = readdirSync('supabase/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort()
  const results = Object.fromEntries(
    (args.results ?? '')
      .split(',')
      .filter(Boolean)
      .map((r) => r.split(':')),
  )
  const record = buildRecord({
    sha,
    previous: args.previous,
    migrations,
    results,
    backup: args.backup,
    subjects,
  })
  console.log(JSON.stringify(record, null, 2))
  const problems = recordProblems(record)
  if (problems.length) {
    console.error('Record incomplete:\n - ' + problems.join('\n - '))
    process.exit(1)
  }
}
