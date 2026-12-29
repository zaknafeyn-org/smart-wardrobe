import { SourceError } from './github.mjs'

// Longer than the source deadline; an interrupted run remains stale until retried.
const leaseMs = 90_000

export async function poll(db, repository, source, clock = Date.now) {
  const started = clock()
  const lease = db.prepare(`INSERT INTO polls VALUES (?, ?, NULL, 'running')
    ON CONFLICT(repository) DO UPDATE SET started = excluded.started, finished = NULL, outcome = 'running'
    WHERE polls.outcome != 'running' OR polls.started <= ?`)
  if (!lease.run(repository, started, started - leaseMs).changes) return { outcome: 'running' }
  const finish = db.prepare(
    "UPDATE polls SET finished = ?, outcome = ? WHERE repository = ? AND started = ? AND outcome = 'running'",
  )
  try {
    const issues = await source.list()
    for (const [number, issue] of issues) issues.set(number, await source.reconcile(issue))
    const observed = db
      .prepare("SELECT number FROM issues WHERE repository = ? AND disposition != 'closed'")
      .all(repository)
    for (const { number } of observed) {
      if (!issues.has(number)) issues.set(number, await source.detail(number))
    }
    db.exec('BEGIN IMMEDIATE')
    try {
      if (!finish.run(clock(), 'ok', repository, started).changes)
        throw new SourceError('Poll lease expired.')
      const save = db.prepare(`INSERT INTO issues VALUES (?, ?, ?)
        ON CONFLICT(repository, number) DO UPDATE SET disposition = excluded.disposition`)
      for (const issue of issues.values()) save.run(repository, issue.number, issue.disposition)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    return { outcome: 'ok', observed: issues.size }
  } catch (error) {
    finish.run(clock(), 'failed', repository, started)
    if (error instanceof SourceError) throw error
    throw new SourceError('Factory poll failed; see local state and check GitHub access.')
  }
}
