/** Entry point for the draft PR pilot. Only the opt-in `dispatch` unit schedules it; `tick` never does. */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { github } from '../github.mjs'
import { checkHostBuilds, checkProtection, githubApi, publishable, publishDraft } from './broker.mjs'
import {
  assertInferredAvailable,
  dispatch,
  lastReport,
  limitsFrom,
  pause,
  paused,
  prepareInferred,
  resume,
  trustedBase,
} from './dispatch.mjs'
import { verify } from './evidence.mjs'
import { fetchBase, git } from './git.mjs'
import { execute } from './orchestrate.mjs'
import { answerFor, resumeAnswered } from './questions.mjs'
import { providers } from './roles.mjs'
import { cancel, createRun, events, finish, getRun, listRuns, openRuns, recover, update } from './runs.mjs'
import { checkHost } from './sandbox.mjs'
import { browsers } from './screens.mjs'
import { assertCurrent, bindScope, readScope, ScopeError } from './scope.mjs'
import { createReporter, issueNumber, outcome, statusWarnings } from './status.mjs'

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))

export const usage = `Usage:
  pilot preflight
  pilot start <issue:N | local:ID> --path <path> [--path <path>] [--implementer openai|anthropic]
  pilot status [run]
  pilot cancel <run>
  pilot recover <run>
  pilot publish <run> --confirm <full head SHA>
  pilot verify <run>
  pilot dispatch                  one unattended wake, from the dedicated checkout only
  pilot dispatch-status
  pilot pause [reason]
  pilot resume`

function publisherToken(env) {
  const file = env.FACTORY_PUBLISH_TOKEN_FILE
  if (!file || !isAbsolute(file) || !existsSync(file)) {
    throw new Error('Set FACTORY_PUBLISH_TOKEN_FILE to the absolute path of the publisher token file.')
  }
  const inside = relative(realpathSync(repositoryRoot), realpathSync(file))
  if (!inside.startsWith('..')) throw new Error('The publisher token file must be outside the checkout.')
  if (statSync(file).mode & 0o077) throw new Error('The publisher token file must have mode 0600.')
  const token = readFileSync(file, 'utf8').trim()
  if (!token) throw new Error('The publisher token file is empty.')
  return token
}

export async function preflight(
  env,
  hostRef = 'refs/remotes/origin/main',
  { api = githubApi, fetcher } = {},
) {
  const problems = []
  let warnings
  const attempt = async (name, work) => {
    try {
      await work()
    } catch (error) {
      problems.push(`${name}: ${error.message}`)
    }
  }
  await attempt('sandbox', () => checkHost())
  for (const name of ['FACTORY_PI_NODE', 'FACTORY_PI_ENTRY', 'FACTORY_PI_PROFILE']) {
    await attempt(name, () => {
      if (!env[name] || !isAbsolute(env[name]) || !existsSync(env[name])) throw new Error('missing path')
    })
  }
  if (env.FACTORY_CLAUDE_BIN) {
    await attempt('FACTORY_CLAUDE_BIN', () => {
      if (!existsSync(env.FACTORY_CLAUDE_BIN)) throw new Error('missing path')
    })
  }
  await attempt('model credentials', () => {
    // Only provider names are read; values are never printed.
    const auth = JSON.parse(readFileSync(join(env.FACTORY_PI_PROFILE ?? '', 'auth.json'), 'utf8'))
    const absent = ['anthropic', 'openai-codex'].filter((provider) => !auth[provider])
    if (absent.length) throw new Error(`no login for ${absent.join(' and ')} in the factory profile`)
  })
  await attempt('publisher', () => checkProtection(githubApi(publisherToken(env))))
  await attempt('host builds', () =>
    checkHostBuilds(git(['-C', repositoryRoot, 'show', `${hostRef}:vercel.json`])),
  )
  // Status reporting never blocks a run, so what is wrong with it is only a warning.
  try {
    const open = await github(env.FACTORY_GITHUB_TOKEN, { fetcher }).list()
    warnings = await statusWarnings(api(publisherToken(env)), open.keys().next().value)
  } catch (error) {
    warnings = [`issue status could not be checked: ${error.message}`]
  }
  if (!existsSync(browsers()))
    warnings.push('no Playwright browsers on this host: drafts will have no pictures')
  return {
    ready: problems.length === 0,
    claudeFallback: Boolean(env.FACTORY_CLAUDE_BIN && env.FACTORY_CLAUDE_PROFILE),
    problems,
    warnings,
  }
}

const summary = (run) => ({
  id: run.id,
  selection: run.selection,
  status: run.interrupted ? 'interrupted' : run.status,
  stage: run.stage,
  reason: run.reason || undefined,
  implementer: run.implementer,
  baseSha: run.baseSha,
  paths: run.paths,
  inferred: run.inferred,
  plannedChange: run.plan?.name,
  repairFrom: run.repairFrom,
  head: run.head,
  review: run.review,
  checks: run.checks?.results.map(({ name, ok, detail }) => ({ name, ok, detail: detail || undefined })),
  screens: run.screens,
  pull: run.pull,
  evidence: run.evidence,
  scheduled: run.scheduled,
  publishError: run.publishError,
  question: run.question ?? undefined,
  answers: run.answers?.length || undefined,
})

export async function main(argv, env, deps = {}) {
  const {
    source = repositoryRoot,
    host = checkHost,
    base = fetchBase,
    run: drive = execute,
    publish = publishDraft,
    api = githubApi,
    fetcher,
    trusted = trustedBase,
    ready = preflight,
    scout,
  } = deps
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      path: { type: 'string', multiple: true },
      implementer: { type: 'string', default: 'openai' },
      confirm: { type: 'string' },
    },
  })
  const [command, subject, ...rest] = positionals
  const needsSubject = ['start', 'cancel', 'recover', 'publish', 'verify']
  const alone = ['preflight', 'dispatch', 'dispatch-status', 'resume']
  if (
    rest.length ||
    ![...needsSubject, ...alone, 'status', 'pause'].includes(command) ||
    (alone.includes(command) && subject) ||
    (needsSubject.includes(command) && !subject) ||
    !providers.includes(values.implementer)
  ) {
    throw new Error(usage)
  }
  if (command === 'preflight') return ready(env)

  const directory =
    env.FACTORY_STATE_DIR ||
    join(env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'smart-wardrobe-factory')
  const db = openRuns(directory)
  const context = { db, env, source, fetcher }
  // Manual issue runs report on the issue too, when a publisher token is configured.
  const reporter = () => {
    try {
      return createReporter({ api: api(publisherToken(env)), directory })
    } catch {
      return null
    }
  }
  const driveAndShow = async (id) => {
    const status = issueNumber(getRun(db, id).selection) ? reporter() : null
    await outcome(status, getRun(db, id))
    try {
      return await drive({ db, id, directory, source, env, onStage: (run) => outcome(status, run) })
    } finally {
      await outcome(status, getRun(db, id))
    }
  }
  /** Continues a run whose question was answered. Dispatch does this by itself for scheduled runs. */
  const takeAnswer = async (id) => {
    const answer = await answerFor({ ...context, baseSha: base(source) }, getRun(db, id))
    if (!answer.bound) {
      await outcome(reporter(), getRun(db, id))
      throw new Error(answer.stopped ?? 'No maintainer has answered the question on the issue yet.')
    }
    if (!resumeAnswered(db, id, answer.bound)) throw new Error('The run is no longer waiting for an answer.')
    return getRun(db, id)
  }
  try {
    if (command === 'pause') {
      pause(directory, subject || 'paused by operator')
      return { paused: true }
    }
    if (command === 'resume') {
      resume(directory)
      return { paused: false }
    }
    if (command === 'dispatch-status') {
      return { paused: paused(directory), limits: limitsFrom(env), last: lastReport(directory) }
    }
    if (command === 'dispatch') {
      return await dispatch(
        { db, directory, source, env, fetcher },
        {
          base: trusted,
          token: publisherToken,
          api,
          preflight: ready,
          drive: (run) => drive(run),
          publish,
          verify,
          read: readScope,
          scout,
        },
      )
    }
    if (command === 'status') {
      if (!subject) return listRuns(db).map(summary)
      return { ...summary(getRun(db, subject)), events: events(db, subject).map((event) => ({ ...event })) }
    }
    if (command === 'cancel') {
      const result = cancel(db, subject)
      const run = getRun(db, subject)
      if (run.status === 'cancelled' && issueNumber(run.selection)) await outcome(reporter(), run)
      return { id: subject, result }
    }
    if (command === 'start') {
      host()
      const baseSha = base(source)
      const bound = await bindScope(subject, values.path ?? [], { ...context, baseSha })
      const { id } = createRun(db, subject, bound.scopeHash, { ...bound, implementer: values.implementer })
      return summary(await driveAndShow(id))
    }
    if (command === 'recover') {
      host()
      const answered = getRun(db, subject).status === 'waiting-answer'
      const run = answered ? await takeAnswer(subject) : recover(db, subject)
      if (run.inferred) {
        const proceed = await prepareInferred({ ...context, directory }, subject, {
          scout,
          api: (...args) => api(publisherToken(env))(...args),
        })
        if (proceed) return summary(await driveAndShow(subject))
        const stopped = getRun(db, subject)
        await outcome(reporter(), stopped)
        return summary(stopped)
      }
      try {
        await assertCurrent(getRun(db, subject), context)
      } catch (error) {
        // A refused scope is final; an unreachable source can be recovered again.
        finish(db, subject, error instanceof ScopeError ? 'needs-maintainer' : 'failed', error.message)
        throw error
      }
      return summary(await driveAndShow(subject))
    }
    const run = getRun(db, subject)
    if (command === 'publish') {
      publishable(run, values.confirm)
      const token = publisherToken(env)
      const connection = api(token)
      const pull = await publish({
        run,
        confirm: values.confirm,
        token,
        api: connection,
        repoDirectory: join(directory, 'pilot', 'runs', run.id, 'implement', 'repo.git'),
        authorize: async () => {
          await assertCurrent(run, context)
          if (run.inferred) await assertInferredAvailable({ ...context, directory }, run, connection)
        },
      })
      update(db, run.id, { patch: { pull } })
      finish(db, run.id, 'published', 'draft published; not verified until verify succeeds')
      if (issueNumber(run.selection)) await outcome(reporter(), getRun(db, run.id))
      return summary(getRun(db, run.id))
    }
    const evidence = await verify(run, api(publisherToken(env)))
    update(db, run.id, { patch: { evidence: { ...evidence, at: new Date().toISOString() } } })
    return evidence
  } finally {
    db.close()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  process.umask(0o077)
  try {
    console.log(JSON.stringify(await main(process.argv.slice(2), process.env), null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
