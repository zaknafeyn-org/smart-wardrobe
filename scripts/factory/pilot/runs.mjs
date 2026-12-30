import { randomUUID } from 'node:crypto'
import { openState } from '../state.mjs'

export class RunError extends Error {}

/** Opens intake state and adds the pilot tables. Only the pilot migrates; polling never does. */
export function openRuns(directory) {
  const db = openState(directory)
  db.exec('BEGIN IMMEDIATE')
  try {
    if (db.prepare('PRAGMA user_version').get().user_version === 1) {
      db.exec(`
        CREATE TABLE runs (
          id TEXT PRIMARY KEY, source TEXT NOT NULL, scope_hash TEXT NOT NULL,
          status TEXT NOT NULL, stage TEXT NOT NULL, claim INTEGER, pid INTEGER,
          cancel INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL
        );
        CREATE UNIQUE INDEX one_claim ON runs (claim) WHERE claim = 1;
        CREATE UNIQUE INDEX one_run_per_scope ON runs (source, scope_hash) WHERE status != 'cancelled';
        CREATE TABLE events (run TEXT NOT NULL, at INTEGER NOT NULL, stage TEXT NOT NULL, note TEXT NOT NULL);
        PRAGMA user_version = 2;
      `)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    db.close()
    throw error
  }
  return db
}

const alive = (pid) => {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

export function getRun(db, id) {
  const row = db.prepare('SELECT * FROM runs WHERE id = ?').get(id)
  if (!row) throw new RunError('Unknown pilot run.')
  const { data, ...run } = row
  return {
    ...run,
    ...JSON.parse(data),
    interrupted: run.status === 'active' && !alive(run.pid),
  }
}

export function listRuns(db) {
  return db
    .prepare('SELECT id FROM runs ORDER BY rowid')
    .all()
    .map(({ id }) => getRun(db, id))
}

const note = (db, id, stage, text) =>
  db.prepare('INSERT INTO events VALUES (?, ?, ?, ?)').run(id, Date.now(), stage, text)

export const events = (db, id) => db.prepare('SELECT at, stage, note FROM events WHERE run = ?').all(id)

/** Claims the single worker slot. The same source and scope always resolves to the same run. */
export function createRun(db, source, scopeHash, data) {
  const existing = db
    .prepare("SELECT id FROM runs WHERE source = ? AND scope_hash = ? AND status != 'cancelled'")
    .get(source, scopeHash)
  if (existing) throw new RunError(`This scope already has run ${existing.id}. Use status or recover.`)
  const id = randomUUID().slice(0, 13)
  try {
    db.prepare("INSERT INTO runs VALUES (?, ?, ?, 'active', 'claimed', 1, ?, 0, ?)").run(
      id,
      source,
      scopeHash,
      process.pid,
      JSON.stringify(data),
    )
  } catch {
    throw new RunError('Another pilot run holds the single worker slot. Check status.')
  }
  note(db, id, 'claimed', 'created')
  return getRun(db, id)
}

/** Durable progress. Throws if the operator asked to cancel, after releasing the claim. */
export function checkpoint(db, id, stage, patch = {}) {
  const run = getRun(db, id)
  if (run.cancel) {
    finish(db, id, 'cancelled', 'cancelled by operator')
    throw new RunError('Run cancelled.')
  }
  if (run.status !== 'active' || run.pid !== process.pid)
    throw new RunError('Run is not owned by this worker.')
  update(db, id, { stage, patch })
  note(db, id, stage, 'checkpoint')
  return getRun(db, id)
}

export function update(db, id, { stage, patch = {} }) {
  const row = db.prepare('SELECT stage, data FROM runs WHERE id = ?').get(id)
  db.prepare('UPDATE runs SET stage = ?, data = ? WHERE id = ?').run(
    stage ?? row.stage,
    JSON.stringify({ ...JSON.parse(row.data), ...patch }),
    id,
  )
}

/** Releases the worker slot with a terminal or resting status. */
export function finish(db, id, status, reason = '') {
  db.prepare('UPDATE runs SET status = ?, claim = NULL, pid = NULL, cancel = 0 WHERE id = ?').run(status, id)
  update(db, id, { patch: { reason } })
  note(db, id, status, reason)
}

export function cancel(db, id) {
  const run = getRun(db, id)
  if (run.status === 'published') throw new RunError('A published run cannot be cancelled; close the draft.')
  if (run.status === 'active' && !run.interrupted) {
    db.prepare('UPDATE runs SET cancel = 1 WHERE id = ?').run(id)
    return 'cancel-requested'
  }
  finish(db, id, 'cancelled', 'cancelled by operator')
  return 'cancelled'
}

/** Reclaims a run resting in `status` without recording a second attempt. */
export function claimWaiting(db, id, status) {
  let result
  try {
    result = db
      .prepare(
        "UPDATE runs SET status = 'active', claim = 1, pid = ?, cancel = 0 WHERE id = ? AND status = ?",
      )
      .run(process.pid, id, status)
  } catch {
    throw new RunError('Another pilot run holds the single worker slot.')
  }
  if (result.changes) note(db, id, getRun(db, id).stage, `resumed from ${status}`)
  return Boolean(result.changes)
}

/** Deliberate takeover of an interrupted or failed run. The caller restarts from the checkpoint. */
export function recover(db, id) {
  const run = getRun(db, id)
  if (!run.interrupted && run.status !== 'failed') {
    throw new RunError('Only interrupted or failed runs can be recovered.')
  }
  try {
    db.prepare("UPDATE runs SET status = 'active', claim = 1, pid = ?, cancel = 0 WHERE id = ?").run(
      process.pid,
      id,
    )
  } catch {
    throw new RunError('Another pilot run holds the single worker slot.')
  }
  note(db, id, run.stage, 'recovered')
  return getRun(db, id)
}
