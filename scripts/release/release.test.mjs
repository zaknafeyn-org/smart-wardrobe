import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkBundle, isProduction } from './bundle-check.mjs'
import { checkEnv } from './guard-env.mjs'
import { buildRecord, changelog, recordProblems } from './record.mjs'

const jwt = (role) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.c2lnbmF0dXJlc2lnbmF0dXJl`
const PROD = {
  VERCEL_ENV: 'production',
  PRODUCTION_SUPABASE_REF: 'abcdwxyz',
  VITE_SUPABASE_URL: 'https://abcdwxyz.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_real',
}

test('a local build with the placeholders passes', () => {
  assert.deepEqual(
    checkEnv({ VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_PUBLISHABLE_KEY: 'x' }),
    [],
  )
})
test('a correct production environment passes', () => assert.deepEqual(checkEnv(PROD), []))
test('a preview that resolves to production fails', () => {
  const p = checkEnv({ ...PROD, VERCEL_ENV: 'preview' })
  assert.ok(p.some((x) => /preview build resolves to the production backend/.test(x)))
})
test('a preview on its own backend passes', () => {
  assert.deepEqual(
    checkEnv({ ...PROD, VERCEL_ENV: 'preview', VITE_SUPABASE_URL: 'https://other111.supabase.co' }),
    [],
  )
})
test('a browser variable named like a secret, or holding an elevated key, fails', () => {
  assert.ok(checkEnv({ ...PROD, VITE_SERVICE_KEY: 'x' }).length)
  assert.ok(checkEnv({ ...PROD, VITE_X: 'sb_secret_abcdefghijk' }).length)
  assert.ok(checkEnv({ ...PROD, VITE_X: jwt('service_role') }).length)
  assert.deepEqual(checkEnv({ ...PROD, VITE_X: jwt('anon') }), [])
})
test('production needs https, a real key and a matching reference', () => {
  assert.ok(checkEnv({ ...PROD, VITE_SUPABASE_URL: 'http://abcdwxyz.supabase.co' }).length)
  assert.ok(checkEnv({ ...PROD, VITE_SUPABASE_PUBLISHABLE_KEY: 'replace-with-local-publishable-key' }).length)
  assert.ok(checkEnv({ ...PROD, PRODUCTION_SUPABASE_REF: undefined }).length)
  assert.ok(checkEnv({ ...PROD, VITE_SUPABASE_URL: 'https://another.supabase.co' }).length)
})
test('a hosted build must have a backend and must not point at a local one', () => {
  assert.ok(checkEnv({ VERCEL_ENV: 'preview' }).length)
  assert.ok(checkEnv({ VERCEL_ENV: 'preview', VITE_SUPABASE_URL: 'http://localhost:54321' }).length)
})

function dist(files) {
  const d = mkdtempSync(join(tmpdir(), 'bundle-'))
  mkdirSync(join(d, 'assets'))
  for (const [n, c] of Object.entries(files)) writeFileSync(join(d, n), c)
  return d
}
test('a clean small bundle passes with its sizes measured', () => {
  const r = checkBundle(dist({ 'assets/index-abc.js': 'u="auth/v1"', 'assets/a.css': 'a{}' }))
  assert.deepEqual(r.problems, [])
  assert.ok(r.sizes.entry > 0 && r.sizes.scripts >= r.sizes.entry)
})
test('credentials in a bundle fail it', () => {
  assert.ok(checkBundle(dist({ 'assets/index-a.js': 'k="sb_secret_abcdefghijklmnop"' })).problems.length)
  assert.ok(checkBundle(dist({ 'assets/index-a.js': `k="${jwt('service_role')}"` })).problems.length)
  assert.ok(
    checkBundle(dist({ 'assets/index-a.js': 'process.env.SUPABASE_SERVICE_ROLE_KEY' })).problems.length,
  )
})
test('the local backend address only fails a production bundle', () => {
  const d = dist({ 'assets/index-a.js': 'u="http://127.0.0.1:54321/auth/v1"' })
  assert.deepEqual(checkBundle(d).problems, [])
  assert.ok(checkBundle(d, { production: true }).problems.length)
})
test('a build without a backend address fails, because its sizes are not the real ones', () => {
  const { problems } = checkBundle(dist({ 'assets/index-a.js': 'console.log(1)' }))
  assert.ok(problems.some((p) => /VITE_SUPABASE_URL/.test(p)))
})
test('a bundle over budget, or with no entry, fails', () => {
  const big = Array.from({ length: 4000 }, (_, i) => `v${i}=${Math.random()};`).join('')
  const r = checkBundle(dist({ 'assets/index-a.js': big }), {
    budget: { entry: 100, scripts: 100, css: 100 },
  })
  assert.ok(r.problems.some((p) => /over the/.test(p)))
  assert.ok(checkBundle(dist({ 'assets/other.js': '1' })).problems.some((p) => /no entry/.test(p)))
})

test('the experimental cutout has its own budget and may not be precached', () => {
  const files = { 'assets/index-a.js': 'u="auth/v1"', 'assets/local-cutout-x.js': 'x'.repeat(2000) }
  const r = checkBundle(dist(files))
  assert.deepEqual(r.problems, [])
  assert.ok(r.sizes.experiment > 0)
  assert.ok(r.sizes.scripts < r.sizes.experiment + r.sizes.entry + 1) // not double counted in the shell budget
  const over = checkBundle(dist(files), { budget: { entry: 1e6, scripts: 1e6, css: 1e6, experiment: 5 } })
  assert.ok(over.problems.some((p) => /experiment is/.test(p)))
  const cached = checkBundle(dist({ ...files, 'sw.js': 'precache("assets/local-cutout-x.js")' }))
  assert.ok(cached.problems.some((p) => /precaches/.test(p)))
  const model = checkBundle(dist({ ...files, 'sw.js': 'url:"models/u2netp.onnx"' }))
  assert.ok(model.problems.some((p) => /precaches/.test(p)))
})

test('the ONNX runtime may not sit in a generically named script', () => {
  const r = checkBundle(
    dist({ 'assets/index-a.js': 'console.log(1)', 'assets/worker-x.js': 'new InferenceSession()' }),
  )
  assert.ok(r.problems.some((p) => /outside the experiment/.test(p)))
  assert.deepEqual(
    checkBundle(
      dist({ 'assets/index-a.js': 'u="auth/v1"', 'assets/local-cutout-x.js': 'new InferenceSession()' }),
    ).problems,
    [],
  )
})

test('the changelog groups conventional subjects', () => {
  const c = changelog(['feat(images): a', 'fix: b', 'docs(progress): c', 'random words'])
  assert.deepEqual(c, { feat: ['images: a'], fix: ['b'], docs: ['progress: c'], other: ['random words'] })
})
test('a record needs a full SHA, a backup reference and passing checks', () => {
  const ok = buildRecord({
    sha: 'a'.repeat(40),
    migrations: ['1.sql', '2.sql'],
    results: { unit: 'passed' },
    backup: 'backup-2027-01-01',
    subjects: ['feat: x'],
  })
  assert.deepEqual(recordProblems(ok), [])
  assert.equal(ok.migrations.latest, '2.sql')
  assert.ok(ok.rollback.length >= 4)
  assert.ok(recordProblems({ ...ok, commit: 'main' }).length)
  assert.ok(recordProblems({ ...ok, backupReference: null }).length)
  assert.ok(recordProblems({ ...ok, checks: { unit: 'failed' } }).length)
  assert.ok(recordProblems({ ...ok, checks: {} }).length)
})
test('the production scan is on for the flag and for Vercel production only', () => {
  assert.equal(isProduction(['node', 'x', '--production'], {}), true)
  assert.equal(isProduction(['node', 'x'], { VERCEL_ENV: 'production' }), true)
  assert.equal(isProduction(['node', 'x'], { VERCEL_ENV: 'preview' }), false)
  assert.equal(isProduction(['node', 'x'], {}), false)
})
