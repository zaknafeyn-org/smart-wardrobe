import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'factory-test-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const checkout = join(directory, 'repo')
  const scripts = join(checkout, 'scripts', 'factory')
  cpSync(fileURLToPath(new URL('.', import.meta.url)), scripts, { recursive: true })
  for (const reference of ['fixture-change', 'archive/archived-change']) {
    const path = join(checkout, 'openspec', 'changes', reference)
    mkdirSync(path, { recursive: true })
    writeFileSync(join(path, '.openspec.yaml'), 'schema: spec-driven\n')
  }
  return (...args) =>
    spawnSync(process.execPath, [join(scripts, 'cli.mjs'), ...args], {
      encoding: 'utf8',
      env: { FACTORY_STATE_DIR: join(directory, 'state') },
    })
}

test('submissions have unique IDs and status survives a fresh process', (t) => {
  const run = fixture(t)
  function result(...args) {
    const child = run(...args)
    assert.equal(child.status, 0, child.stderr)
    return JSON.parse(child.stdout)
  }
  const first = result('submit', 'direct', 'One request')
  const second = result('submit', 'direct', 'One request')
  assert.match(first.id, /^local:[a-f0-9-]+$/)
  assert.notEqual(first.id, second.id)
  const snapshot = result('status')
  assert.equal(snapshot.mode, 'dry-run')
  assert.equal(snapshot.stale, true)
  assert.deepEqual(snapshot.submissions, [first, second])
  assert.ok(!JSON.stringify(snapshot).includes('One request'))
})

test('only active OpenSpec references are recorded and no job starts', (t) => {
  const run = fixture(t)
  for (const reference of ['missing-change', 'archived-change', 'archive/archived-change']) {
    assert.equal(run('submit', 'openspec', reference).status, 1)
  }
  assert.deepEqual(JSON.parse(run('status').stdout).submissions, [])
  const child = run('submit', 'openspec', 'fixture-change')
  assert.equal(child.status, 0, child.stderr)
  const snapshot = JSON.parse(run('status').stdout)
  assert.deepEqual(snapshot.submissions, [JSON.parse(child.stdout)])
  assert.equal(snapshot.poll, null)
  assert.deepEqual(snapshot.issues, [])
})

test('doctor returns nonzero for inaccessible state', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'factory-doctor-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const file = join(directory, 'not-a-directory')
  writeFileSync(file, 'secret-fixture')
  const child = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./cli.mjs', import.meta.url)), 'doctor'],
    {
      encoding: 'utf8',
      env: { FACTORY_STATE_DIR: file },
    },
  )
  assert.equal(child.status, 1)
  assert.match(child.stderr, /Unable to open local factory state/)
  assert.doesNotMatch(child.stderr, /secret-fixture|not-a-directory/)
})
