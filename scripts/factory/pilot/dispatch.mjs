/**
 * Unattended selection: one approved issue per wake, through the same pilot as a manual run, to a
 * draft. The issue approval is the authority to publish. Nothing here can merge or mark ready.
 */
import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { github, repository } from '../github.mjs'
import { git } from './git.mjs'
import { createRun, finish, getRun, listRuns, update } from './runs.mjs'
import { assertCurrent, bindScope, ScopeError } from './scope.mjs'
import { createReporter, issueNumber, outcome as showOutcome, skipped as showSkipped } from './status.mjs'

export const pathsHeading = 'Files the change may touch'
export const defaults = { perDay: 12, openDrafts: 3, failures: 2 }
const remote = `https://github.com/${repository}.git`
const day = 24 * 60 * 60 * 1000

/** Paths from the single declared section of the approved text. Anything unclear yields a refusal. */
export function declaredPaths(text) {
  const lines = text.split(/\r?\n/)
  const starts = lines.flatMap((line, i) => (line.trim() === `### ${pathsHeading}` ? [i] : []))
  if (!starts.length) throw new ScopeError(`No "${pathsHeading}" section.`)
  if (starts.length > 1) throw new ScopeError(`More than one "${pathsHeading}" section.`)
  const rest = lines.slice(starts[0] + 1)
  const end = rest.findIndex((line) => line.startsWith('#'))
  const paths = (end < 0 ? rest : rest.slice(0, end))
    .map((line) =>
      line
        .trim()
        .replace(/^[-*] /, '')
        .replace(/^`(.*)`$/, '$1'),
    )
    .filter((line) => line && line !== '_No response_')
  if (!paths.length) throw new ScopeError(`The "${pathsHeading}" section is empty.`)
  const invalid = paths.find((path) => !/^[\w@-][\w./@-]*$/.test(path))
  if (invalid) throw new ScopeError(`Not a repository path: ${invalid.slice(0, 80)}`)
  return [...new Set(paths.map((path) => path.replace(/\/+$/, '')))]
}

const within = (path, scope) => path === scope || path.startsWith(`${scope}/`)
export const overlaps = (a, b) => a.some((x) => b.some((y) => within(x, y) || within(y, x)))

// Pause and resume are files, so they work while a run holds the database and need no schema change.
const file = (directory, name) => join(directory, `dispatch.${name}.json`)
const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null)
export const paused = (directory) => readJson(file(directory, 'paused'))
export const lastReport = (directory) => readJson(file(directory, 'last'))

export function pause(directory, reason, now = Date.now()) {
  writeFileSync(file(directory, 'paused'), JSON.stringify({ reason, at: now }), { mode: 0o600 })
}

export function resume(directory, now = Date.now()) {
  rmSync(file(directory, 'paused'), { force: true })
  // Failures before this point no longer count toward the automatic pause.
  writeFileSync(file(directory, 'resumed'), JSON.stringify({ at: now }), { mode: 0o600 })
}

export function limitsFrom(env) {
  const names = {
    perDay: 'FACTORY_DISPATCH_MAX_PER_DAY',
    openDrafts: 'FACTORY_DISPATCH_MAX_DRAFTS',
    failures: 'FACTORY_DISPATCH_MAX_FAILURES',
  }
  return Object.fromEntries(
    Object.entries(names).map(([key, name]) => {
      const value = env[name] === undefined ? defaults[key] : Number(env[name])
      if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer.`)
      return [key, value]
    }),
  )
}

/**
 * Guards against running unfinished code by accident: only the dedicated checkout, clean, at a
 * commit already on the default branch. Returns the current default branch SHA, fetched over HTTPS.
 */
export function trustedBase(source, env, url = remote) {
  const expected = env.FACTORY_DISPATCH_CHECKOUT
  if (!expected || !isAbsolute(expected) || realpathSync(expected) !== realpathSync(source)) {
    throw new Error('Dispatch runs only from the checkout named by FACTORY_DISPATCH_CHECKOUT.')
  }
  if (git(['-C', source, 'status', '--porcelain', '--untracked-files=all']).trim()) {
    throw new Error('The dispatch checkout has local changes.')
  }
  git(['-C', source, 'fetch', '--quiet', '--no-tags', url, '+refs/heads/main:refs/remotes/factory/main'])
  try {
    git(['-C', source, 'merge-base', '--is-ancestor', 'HEAD', 'refs/remotes/factory/main'])
  } catch {
    throw new Error('The dispatch checkout holds a commit that is not on the default branch.')
  }
  return git(['-C', source, 'rev-parse', '--verify', 'refs/remotes/factory/main^{commit}']).trim()
}

const claimedAt = (db, id) =>
  db.prepare("SELECT min(at) AS at FROM events WHERE run = ? AND stage = 'claimed'").get(id).at

const failed = (run) => run.status === 'failed' || Boolean(run.publishError)

/** Refreshes published drafts and returns those still open. Unreadable ones count as open. */
async function openDrafts(db, api, verify, reporter) {
  const open = []
  for (const run of listRuns(db)) {
    if (run.status !== 'published' || run.pullClosed) continue
    const pull = await api('GET', `/pulls/${run.pull.number}`)
    if (pull && pull.state !== 'open') {
      update(db, run.id, { patch: { pullClosed: true } })
      const issue = issueNumber(run.selection)
      // A merge closes the issue by itself; only a draft closed without one needs saying.
      if (issue && !pull.merged) {
        await reporter.show(
          issue,
          'closed',
          'The draft was closed without merging. To try again, edit the issue and add `factory:ready` again.',
        )
      }
      continue
    }
    open.push(run)
    if (pull && (run.evidence?.status !== 'verified' || run.evidence.head !== pull.head?.sha)) {
      const evidence = await verify(run, api)
      update(db, run.id, { patch: { evidence } })
    }
  }
  return open
}

/** The oldest approved issue that was never attempted and can start now, with why others cannot. */
async function select({ context, drafts, skipped }) {
  const { db, env, fetcher } = context
  const source = github(env.FACTORY_GITHUB_TOKEN, {
    fetcher,
    maintainers: (env.FACTORY_MAINTAINERS || '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  })
  const issues = [...(await source.list()).values()].sort((a, b) => a.number - b.number)
  const runs = listRuns(db)
  for (const issue of issues) {
    if ((await source.reconcile(issue)).disposition !== 'ready') continue
    const selection = `issue:${issue.number}`
    // `tell` is false where the issue already shows the result of an earlier run.
    const skip = (reason, { tell = true, waiting = false } = {}) =>
      skipped.push({ issue: issue.number, reason, tell, waiting })
    if (drafts.some((run) => run.selection === selection)) {
      skip('it already has an open factory draft', { tell: false })
      continue
    }
    let bound
    try {
      const paths = declaredPaths((await context.read(selection)).text)
      bound = await bindScope(selection, paths, context)
    } catch (error) {
      // Only a refusal of this issue is skipped; an unreadable source stops the wake.
      if (!(error instanceof ScopeError)) throw error
      skip(error.message)
      continue
    }
    if (runs.some((run) => run.selection === selection && run.revision === bound.revision)) {
      skip('this approved revision was already attempted', { tell: false })
      continue
    }
    if (drafts.some((run) => overlaps(run.paths, bound.paths))) {
      skip('its paths overlap an open factory draft', { waiting: true })
      continue
    }
    return bound
  }
  return null
}

/**
 * One wake. `deps.base` proves the runtime is trusted and must run first; the publisher token is
 * read only afterwards.
 */
export async function dispatch({ db, directory, source, env, fetcher }, deps) {
  const { base, token, api: connect, preflight, drive, publish, verify, read, now = Date.now } = deps
  const skipped = []
  let reporter
  const report = (outcome, extra = {}) => {
    const result = {
      at: now(),
      outcome,
      ...extra,
      ...(skipped.length ? { skipped: skipped.map(({ issue, reason }) => ({ issue, reason })) } : {}),
      ...(reporter?.errors.length ? { statusErrors: reporter.errors } : {}),
    }
    writeFileSync(file(directory, 'last'), JSON.stringify(result, null, 2), { mode: 0o600 })
    return result
  }
  const stopped = paused(directory)
  if (stopped) return report('paused', { reason: stopped.reason })

  const limits = limitsFrom(env)
  const baseSha = base(source, env)
  const publisher = token(env)
  const api = connect(publisher)
  const context = { db, env, source, fetcher, baseSha, read: (selection) => read(selection, context) }
  reporter = createReporter({ api, directory })
  const drafts = await openDrafts(db, api, verify, reporter)

  const scheduled = () => listRuns(db).filter((run) => run.scheduled)
  const stopAfter = (run) => {
    const since = readJson(file(directory, 'resumed'))?.at ?? 0
    const recent = scheduled()
      .filter((item) => claimedAt(db, item.id) >= since && !['cancelled', 'active'].includes(item.status))
      .slice(-limits.failures)
    const auth = /^auth:|HTTP 401/.test(run.publishError ?? (run.status === 'failed' ? run.reason : ''))
    if (auth) pause(directory, `authentication failure in run ${run.id}`, now())
    else if (recent.length === limits.failures && recent.every(failed)) {
      pause(directory, `${limits.failures} consecutive failed runs`, now())
    }
  }

  async function deliver(id) {
    const run = getRun(db, id)
    try {
      const pull = await publish({
        run,
        confirm: run.head,
        token: publisher,
        api,
        repoDirectory: join(directory, 'pilot', 'runs', id, 'implement', 'repo.git'),
        authorize: async () => {
          if (paused(directory)) throw new Error('Dispatch is paused.')
          await assertCurrent(run, context)
        },
      })
      // The PR number is saved first: a published run without one could not be checked again.
      update(db, id, { patch: { pull } })
      finish(db, id, 'published', 'draft published by dispatch; not verified until ci succeeds')
      await showOutcome(reporter, getRun(db, id))
      return report('published', { run: id, pull: pull.number })
    } catch (error) {
      // A pause is not a failure: the run stays ready and is published after resume.
      if (paused(directory)) {
        await showOutcome(reporter, getRun(db, id), { waiting: true })
        return report('paused', { run: id })
      }
      if (error instanceof ScopeError) finish(db, id, 'needs-maintainer', error.message)
      else update(db, id, { patch: { publishError: error.message } })
      stopAfter(getRun(db, id))
      await showOutcome(reporter, getRun(db, id))
      return report('publish-refused', { run: id, reason: error.message })
    }
  }

  const holder = listRuns(db).find((run) => run.status === 'active')
  if (holder) {
    const issue = issueNumber(holder.selection)
    if (holder.interrupted && issue) {
      await reporter.show(
        issue,
        'needs-maintainer',
        `Run \`${holder.id}\` was interrupted. Use \`pilot recover ${holder.id}\` or \`pilot cancel ${holder.id}\` on the factory host.`,
      )
    }
    return report('busy', { run: holder.id, interrupted: holder.interrupted })
  }
  if (drafts.length >= limits.openDrafts)
    return report('limit', { limit: 'open drafts', open: drafts.length })

  // A run that passed its checks but was not published, because of a pause or a killed service.
  const waiting = scheduled().find(
    (run) => run.status === 'ready' && !run.publishError && !drafts.some((d) => overlaps(d.paths, run.paths)),
  )
  if (waiting) return deliver(waiting.id)

  const today = scheduled().filter((run) => claimedAt(db, run.id) > now() - day)
  if (today.length >= limits.perDay)
    return report('limit', { limit: 'runs per 24 hours', runs: today.length })

  const bound = await select({ context, drafts, skipped })
  for (const item of skipped.filter((entry) => entry.tell)) {
    await showSkipped(reporter, item.issue, item.reason, item.waiting)
  }
  if (!bound) return report('idle')

  const check = await preflight(env, baseSha)
  if (!check.ready) return report('not-ready', { problems: check.problems })
  if (paused(directory)) return report('paused')

  const { id } = createRun(db, bound.selection, bound.scopeHash, {
    ...bound,
    implementer: 'openai',
    scheduled: true,
  })
  await showOutcome(reporter, getRun(db, id))
  try {
    await drive({ db, id, directory, source, env })
  } catch (error) {
    // The operator cancelled it; anything else leaves the run for recovery.
    if (getRun(db, id).status !== 'cancelled') throw error
  }
  const run = getRun(db, id)
  if (run.status === 'ready') return deliver(id)
  stopAfter(run)
  await showOutcome(reporter, run)
  return report(run.status, { run: id, reason: run.reason })
}
