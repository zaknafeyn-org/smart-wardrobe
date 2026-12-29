import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const intervalMs = 600_000

export function openState(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(directory, 'intake.sqlite'))
  try {
    db.exec('PRAGMA busy_timeout = 1000; PRAGMA journal_mode = WAL; BEGIN IMMEDIATE;')
    const version = db.prepare('PRAGMA user_version').get().user_version
    if (version === 0) {
      db.exec(`
        CREATE TABLE submissions (id TEXT PRIMARY KEY, kind TEXT NOT NULL, value TEXT NOT NULL);
        CREATE TABLE issues (
          repository TEXT NOT NULL, number INTEGER NOT NULL, disposition TEXT NOT NULL,
          PRIMARY KEY (repository, number)
        );
        CREATE TABLE polls (
          repository TEXT PRIMARY KEY, started INTEGER NOT NULL, finished INTEGER, outcome TEXT NOT NULL
        );
        PRAGMA user_version = 1;
      `)
    } else if (version !== 1 && version !== 2) {
      // Version 2 only adds pilot tables (see pilot/runs.mjs); intake tables are unchanged.
      throw new Error('Unsupported factory state schema.')
    }
    db.exec('COMMIT')
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

export function submit(db, kind, value) {
  const id = `local:${randomUUID()}`
  db.prepare('INSERT INTO submissions VALUES (?, ?, ?)').run(id, kind, value)
  return { id, kind }
}

export function status(db, repository, now = Date.now()) {
  const poll =
    db.prepare('SELECT started, finished, outcome FROM polls WHERE repository = ?').get(repository) ?? null
  const current = poll?.outcome === 'ok' && now - poll.started < intervalMs
  const issues = db
    .prepare('SELECT number, disposition FROM issues WHERE repository = ? ORDER BY number')
    .all(repository)
    .map(({ number, disposition }) => ({ number, disposition, eligible: current && disposition === 'ready' }))
  const submissions = db.prepare('SELECT id, kind FROM submissions ORDER BY rowid').all()
  return { mode: 'dry-run', repository, poll, stale: !current, issues, submissions }
}
