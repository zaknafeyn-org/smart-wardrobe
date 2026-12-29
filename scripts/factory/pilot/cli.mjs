/** Operator entry point for the draft PR pilot. Nothing schedules it and `tick` never calls it. */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, relative } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { checkHostBuilds, checkProtection, githubApi, publishable, publishDraft } from './broker.mjs'
import { verify } from './evidence.mjs'
import { fetchBase, git } from './git.mjs'
import { execute } from './orchestrate.mjs'
import { providers } from './roles.mjs'
import { cancel, createRun, events, finish, getRun, listRuns, openRuns, recover, update } from './runs.mjs'
import { checkHost } from './sandbox.mjs'
import { assertCurrent, bindScope, ScopeError } from './scope.mjs'

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))

export const usage = `Usage:
  pilot preflight
  pilot start <issue:N | local:ID> --path <path> [--path <path>] [--implementer openai|anthropic]
  pilot status [run]
  pilot cancel <run>
  pilot recover <run>
  pilot publish <run> --confirm <full head SHA>
  pilot verify <run>`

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

async function preflight(env) {
  const problems = []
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
  await attempt('model credentials', () => {
    // Only provider names are read; values are never printed.
    const auth = JSON.parse(readFileSync(join(env.FACTORY_PI_PROFILE ?? '', 'auth.json'), 'utf8'))
    const absent = ['anthropic', 'openai-codex'].filter((provider) => !auth[provider])
    if (absent.length) throw new Error(`no login for ${absent.join(' and ')} in the factory profile`)
  })
  await attempt('publisher', () => checkProtection(githubApi(publisherToken(env))))
  await attempt('host builds', () =>
    checkHostBuilds(git(['-C', repositoryRoot, 'show', 'refs/remotes/origin/main:vercel.json'])),
  )
  return {
    ready: problems.length === 0,
    claudeFallback: Boolean(env.FACTORY_CLAUDE_BIN && env.FACTORY_CLAUDE_PROFILE),
    problems,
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
  head: run.head,
  review: run.review,
  checks: run.checks?.results.map(({ name, ok, detail }) => ({ name, ok, detail: detail || undefined })),
  pull: run.pull,
  evidence: run.evidence,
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
  if (
    rest.length ||
    ![...needsSubject, 'status', 'preflight'].includes(command) ||
    (needsSubject.includes(command) && !subject) ||
    !providers.includes(values.implementer)
  ) {
    throw new Error(usage)
  }
  if (command === 'preflight') return preflight(env)

  const directory =
    env.FACTORY_STATE_DIR ||
    join(env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'smart-wardrobe-factory')
  const db = openRuns(directory)
  const context = { db, env, source, fetcher }
  const drives = (id) => drive({ db, id, directory, source, env })
  try {
    if (command === 'status') {
      if (!subject) return listRuns(db).map(summary)
      return { ...summary(getRun(db, subject)), events: events(db, subject).map((event) => ({ ...event })) }
    }
    if (command === 'cancel') return { id: subject, result: cancel(db, subject) }
    if (command === 'start') {
      host()
      const baseSha = base(source)
      const bound = await bindScope(subject, values.path ?? [], { ...context, baseSha })
      const { id } = createRun(db, subject, bound.scopeHash, { ...bound, implementer: values.implementer })
      return summary(await drives(id))
    }
    if (command === 'recover') {
      host()
      recover(db, subject)
      try {
        await assertCurrent(getRun(db, subject), context)
      } catch (error) {
        // A refused scope is final; an unreachable source can be recovered again.
        finish(db, subject, error instanceof ScopeError ? 'needs-maintainer' : 'failed', error.message)
        throw error
      }
      return summary(await drives(subject))
    }
    const run = getRun(db, subject)
    if (command === 'publish') {
      publishable(run, values.confirm)
      const token = publisherToken(env)
      const pull = await publish({
        run,
        confirm: values.confirm,
        token,
        api: api(token),
        repoDirectory: join(directory, 'pilot', 'runs', run.id, 'implement', 'repo.git'),
        authorize: () => assertCurrent(run, context),
      })
      finish(db, run.id, 'published', 'draft published; not verified until verify succeeds')
      update(db, run.id, { patch: { pull } })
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
