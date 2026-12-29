import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { poll } from '../poll.mjs'
import { openState, status, submit } from '../state.mjs'
import { cancel, checkpoint, createRun, finish, getRun, openRuns, recover } from './runs.mjs'

function directory(t) {
  const path = mkdtempSync(join(tmpdir(), 'factory-runs-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}

test('migrates intake state once and leaves polling behaviour unchanged', async (t) => {
  const dir = directory(t)
  let db = openState(dir)
  const local = submit(db, 'direct', 'Fix a typo')
  db.close()
  openRuns(dir).close()
  openRuns(dir).close()
  db = openState(dir)
  t.after(() => db.close())
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2)
  assert.deepEqual(
    status(db, 'o/r').submissions.map((row) => ({ ...row })),
    [{ id: local.id, kind: 'direct' }],
  )
  assert.equal((await poll(db, 'o/r', { list: async () => new Map() })).outcome, 'ok')
  assert.equal(db.prepare('SELECT count(*) AS n FROM runs').get().n, 0)
})

test('one claim, one run per scope, cancellation and release', (t) => {
  const db = openRuns(directory(t))
  t.after(() => db.close())
  const run = createRun(db, 'issue:1', 'aaa', { paths: [] })
  assert.throws(() => createRun(db, 'issue:2', 'bbb', {}), /single worker slot/)
  assert.throws(() => createRun(db, 'issue:1', 'aaa', {}), new RegExp(run.id))
  assert.throws(() => recover(db, run.id), /interrupted or failed/)
  assert.equal(cancel(db, run.id), 'cancel-requested')
  assert.throws(() => checkpoint(db, run.id, 'implementing'), /cancelled/)
  assert.equal(getRun(db, run.id).status, 'cancelled')
  const next = createRun(db, 'issue:1', 'aaa', {})
  finish(db, next.id, 'blocked', 'findings')
  createRun(db, 'issue:2', 'bbb', {})
})

test('a dead worker leaves a visible checkpoint that needs deliberate recovery', (t) => {
  const dir = directory(t)
  const module = new URL('./runs.mjs', import.meta.url).href
  const child = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { openRuns, createRun, checkpoint } from ${JSON.stringify(module)}
       const db = openRuns(${JSON.stringify(dir)})
       const run = createRun(db, 'issue:3', 'ccc', {})
       checkpoint(db, run.id, 'committed', { head: 'abc' })
       console.log(run.id)`,
    ],
    { encoding: 'utf8' },
  )
  assert.equal(child.status, 0, child.stderr)
  const db = openRuns(dir)
  t.after(() => db.close())
  const id = child.stdout.trim()
  assert.deepEqual(
    [getRun(db, id).interrupted, getRun(db, id).stage, getRun(db, id).head],
    [true, 'committed', 'abc'],
  )
  assert.throws(() => createRun(db, 'issue:4', 'ddd', {}), /single worker slot/)
  assert.throws(() => createRun(db, 'issue:3', 'ccc', {}), /already has run/)
  assert.equal(recover(db, id).interrupted, false)
})
