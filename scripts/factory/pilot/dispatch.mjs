/**
 * Unattended selection: one approved issue per wake, through the same pilot as a manual run, to a
 * draft. The issue approval is the authority to publish. Nothing here can merge or mark ready.
 */
import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { github, repository } from '../github.mjs'
import { discover, exactPaths } from './discovery.mjs'
import { git } from './git.mjs'
import { answerFor, ask, resumeAnswered } from './questions.mjs'
import { checkpoint, claimWaiting, createRun, finish, getRun, listRuns, update } from './runs.mjs'
import { assertCurrent, bindSnapshot, ScopeError } from './scope.mjs'
import { createReporter, issueNumber, outcome as showOutcome, skipped as showSkipped } from './status.mjs'

export const pathsHeading = 'Files the change may touch'
export const defaults = { perDay: 12, openDrafts: 3, failures: 2 }
const remote = `https://github.com/${repository}.git`
const day = 24 * 60 * 60 * 1000

/** Null means omitted; malformed explicit paths are never a discovery request. */
export function declaredPaths(text) {
  const lines = text.split(/\r?\n/)
  const starts = lines.flatMap((line, i) => (line.trim() === `### ${pathsHeading}` ? [i] : []))
  if (!starts.length) return null
  if (starts.length > 1) throw new ScopeError(`More than one "${pathsHeading}" section.`)
  const rest = lines.slice(starts[0] + 1)
  const end = rest.findIndex((line) => /^ {0,3}#{1,6}\s/.test(line))
  const paths = (end < 0 ? rest : rest.slice(0, end))
    .map((line) =>
      line
        .trim()
        .replace(/^[-*] /, '')
        .replace(/^`(.*)`$/, '$1'),
    )
    .filter(Boolean)
  if (!paths.length || (paths.length === 1 && paths[0] === '_No response_')) return null
  const invalid = paths.find((path) => path === '_No response_' || !/^[\w@-][\w./@-]*$/.test(path))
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

const waitingStates = ['waiting-scope', 'waiting-answer']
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
      if (issue && pull.merged) await reporter.show(issue, 'merged', 'The draft was merged.')
      else if (issue) {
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
      const scope = await context.read(selection)
      const paths = declaredPaths(scope.text.split('\n').slice(1).join('\n'))
      bound = bindSnapshot(selection, paths, scope, context.baseSha)
    } catch (error) {
      // Only a refusal of this issue is skipped; an unreadable source stops the wake.
      if (!(error instanceof ScopeError)) throw error
      skip(error.message)
      continue
    }
    const attempted = runs.find((run) => run.selection === selection && run.revision === bound.revision)
    if (attempted) {
      if (!waitingStates.includes(attempted.status))
        skip('this approved revision was already attempted', { tell: false })
      continue
    }
    if (bound.paths && drafts.some((run) => overlaps(run.paths, bound.paths))) {
      skip('its paths overlap an open factory draft', { waiting: true })
      continue
    }
    return bound
  }
  return null
}

class ScopeWait extends Error {}

const draftOverlap = (draft, run) =>
  draft.id !== run.id &&
  (draft.selection === run.selection || (run.paths && overlaps(draft.paths, run.paths)))

/** Recheck just before editing or publishing, including drafts opened since the wake. */
export async function assertInferredAvailable({ db, directory }, run, api) {
  if (paused(directory)) throw new ScopeWait('Dispatch is paused.')
  for (const draft of listRuns(db)) {
    if (draft.status !== 'published' || draft.pullClosed || !draftOverlap(draft, run)) continue
    const pull = await api('GET', `/pulls/${draft.pull.number}`)
    if (!pull || pull.state === 'open') throw new ScopeWait('Its paths overlap an open factory draft.')
  }
  if (paused(directory)) throw new ScopeWait('Dispatch is paused.')
}

/** Freezes scope before any write role can run. Never submit the same discovery twice. */
export async function prepareInferred(context, id, { scout = discover, api }) {
  const { db } = context
  try {
    let run = getRun(db, id)
    await assertCurrent(run, context)
    if (!run.paths) {
      if (run.stage === 'discovering') {
        throw new ScopeError('File discovery did not finish. Edit and reapprove the issue to try again.')
      }
      await assertInferredAvailable(context, run, api)
      run = checkpoint(db, id, 'discovering')
      const answer = await scout({ ...context, run })
      const records = [...(run.records ?? []), answer.record]
      checkpoint(db, id, 'discovering', { records })
      if (answer.result.status === 'needs-info') {
        ask(db, id, answer.result.questions)
        return false
      }
      if (answer.result.status === 'escalate')
        throw new ScopeError('Discovery could not identify a safe scope.')
      const paths = exactPaths(answer.result.paths, { source: context.source, baseSha: run.baseSha })
      const bound = bindSnapshot(run.selection, paths, run, run.baseSha)
      // The SQL claim key stays tied to the pending revision; the saved hash binds the resolved list.
      run = checkpoint(db, id, 'scope-resolved', bound)
      await assertCurrent(run, context)
    }
    await assertInferredAvailable(context, run, api)
    checkpoint(db, id, run.stage)
    return true
  } catch (error) {
    const run = getRun(db, id)
    if (run.status === 'cancelled') return false
    if (run.cancel) {
      finish(db, id, 'cancelled', 'cancelled by operator')
      return false
    }
    if (error instanceof ScopeWait) {
      finish(db, id, 'waiting-scope', error.message)
      return false
    }
    const result = error instanceof ScopeError || error.kind === 'output' ? 'needs-maintainer' : 'failed'
    finish(db, id, result, `${error.kind ? `${error.kind}: ` : ''}${error.message}`.slice(0, 500))
    return false
  }
}

/**
 * One wake. `deps.base` proves the runtime is trusted and must run first; the publisher token is
 * read only afterwards.
 */
export async function dispatch({ db, directory, source, env, fetcher }, deps) {
  const { base, token, api: connect, preflight, drive, publish, verify, read, scout, now = Date.now } = deps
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
  const context = {
    db,
    directory,
    env,
    source,
    fetcher,
    baseSha,
    read: (selection) => read(selection, context),
  }
  reporter = createReporter({ api, directory })
  const drafts = await openDrafts(db, api, verify, reporter)
  const asking = () => listRuns(db).filter((run) => run.status === 'waiting-answer')
  // Posts a question that an earlier wake could not; nothing happens when it is already there.
  for (const run of asking()) await showOutcome(reporter, run)

  const scheduled = () => listRuns(db).filter((run) => run.scheduled)
  const stopAfter = (run) => {
    const since = readJson(file(directory, 'resumed'))?.at ?? 0
    const recent = scheduled()
      .filter(
        (item) =>
          claimedAt(db, item.id) >= since && !['cancelled', 'active', ...waitingStates].includes(item.status),
      )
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
          if (run.inferred) await assertInferredAvailable(context, run, api)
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
      if (error instanceof ScopeWait) return report('waiting-scope', { run: id, reason: error.message })
      if (error instanceof ScopeError) finish(db, id, 'needs-maintainer', error.message)
      else update(db, id, { patch: { publishError: error.message } })
      stopAfter(getRun(db, id))
      await showOutcome(reporter, getRun(db, id))
      return report('publish-refused', { run: id, reason: error.message })
    }
  }

  async function runClaimed(id) {
    const run = getRun(db, id)
    await showOutcome(reporter, run)
    try {
      if (!run.inferred || (await prepareInferred(context, id, { scout, api }))) {
        await drive({ db, id, directory, source, env, onStage: (step) => showOutcome(reporter, step) })
      }
    } catch (error) {
      // The operator cancelled it; anything else leaves the run for recovery.
      if (getRun(db, id).status !== 'cancelled') throw error
    }
    const result = getRun(db, id)
    if (result.status === 'ready') return deliver(id)
    stopAfter(result)
    await showOutcome(reporter, result)
    return report(result.status, { run: id, reason: result.reason })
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
    (run) => run.status === 'ready' && !run.publishError && !drafts.some((d) => draftOverlap(d, run)),
  )
  if (waiting) return deliver(waiting.id)

  const held = scheduled().filter((run) => run.status === 'waiting-scope')
  for (const run of held) {
    if (drafts.some((draft) => draftOverlap(draft, run))) {
      skipped.push({
        issue: issueNumber(run.selection),
        reason: 'its paths overlap an open factory draft',
        tell: false,
      })
      continue
    }
    const check = await preflight(env, run.baseSha)
    if (!check.ready) return report('not-ready', { problems: check.problems })
    if (paused(directory)) return report('paused')
    if (claimWaiting(db, run.id, 'waiting-scope')) return runClaimed(run.id)
  }

  for (const run of asking().filter((item) => item.scheduled)) {
    const answer = await answerFor(context, run)
    if (answer.stopped) await showOutcome(reporter, getRun(db, run.id))
    if (!answer.bound) continue
    const check = await preflight(env, baseSha)
    if (!check.ready) return report('not-ready', { problems: check.problems })
    if (paused(directory)) return report('paused')
    if (resumeAnswered(db, run.id, answer.bound)) return runClaimed(run.id)
  }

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
    inferred: bound.paths === null,
  })
  return runClaimed(id)
}
