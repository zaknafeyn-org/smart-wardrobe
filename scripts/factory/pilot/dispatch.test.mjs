import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { main } from './cli.mjs'
import { publishDraft } from './broker.mjs'
import { declaredPaths, overlaps, trustedBase } from './dispatch.mjs'
import { discover } from './discovery.mjs'
import { implemented, passed, specPassed } from './fixtures/answers.mjs'
import { plannedFor, planTool } from './fixtures/planning.mjs'
import { tracker } from './fixtures/tracker.mjs'
import { git } from './git.mjs'
import { execute } from './orchestrate.mjs'
import { RunnerError } from './runner.mjs'
import { createRun, openRuns } from './runs.mjs'

const body = (...paths) => `Wrong word.\n\n### Files the change may touch\n\n${paths.join('\n')}`

test('takes paths only from one clear section of the approved text', () => {
  assert.deepEqual(declaredPaths(`T\n\n${body('- `README.md`', 'docs/', 'README.md')}\n### Impact\nsrc`), [
    'README.md',
    'docs',
  ])
  assert.deepEqual(declaredPaths(body('README.md').replace(/\n/g, '\r\n')), ['README.md'])
  for (const text of ['T\n\nREADME.md', body('_No response_'), body('')]) {
    assert.equal(declaredPaths(text), null)
  }
  for (const [text, reason] of [
    [body('_No response_', 'README.md'), /Not a repository path/],
    [`${body('README.md')}\n\n### Files the change may touch\n\ndocs`, /More than one/],
    [body('please change the README'), /Not a repository path/],
    [body('../secrets'), /Not a repository path/],
  ]) {
    assert.throws(() => declaredPaths(text), reason, text)
  }
  assert.ok(overlaps(['docs'], ['docs/A.md']) && overlaps(['docs/A.md'], ['docs']))
  assert.ok(!overlaps(['docs/A.md'], ['docs/AB.md', 'README.md']))
})

/** A repository, a fake GitHub with several issues and pull requests, and a scripted pilot. */
function world(t, issues) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-dispatch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const source = join(dir, 'source')
  git(['init', '--quiet', '--initial-branch=main', source])
  writeFileSync(join(source, 'README.md'), 'Wardobe\n')
  mkdirSync(join(source, 'docs'))
  writeFileSync(join(source, 'docs', 'guide.md'), 'guide\n')
  mkdirSync(join(source, 'apps/web/src'), { recursive: true })
  writeFileSync(join(source, 'apps/web/src/colors.ts'), 'export const swatches = false\n')
  git(['-C', source, 'add', '.'])
  git(['-C', source, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'base'])
  const baseSha = git(['-C', source, 'rev-parse', 'HEAD']).trim()
  writeFileSync(join(dir, 'token'), 'secret-fixture', { mode: 0o600 })
  const env = {
    FACTORY_STATE_DIR: join(dir, 'state'),
    FACTORY_GITHUB_TOKEN: 'fixture',
    FACTORY_MAINTAINERS: 'maintainer',
    FACTORY_PUBLISH_TOKEN_FILE: join(dir, 'token'),
  }
  const w = {
    env,
    source,
    baseSha,
    issues: new Map(Object.entries(issues).map(([n, issue]) => [Number(n), issue])),
    pulls: new Map(),
    tracker: tracker(),
    models: [],
    questions: {},
    prompts: [],
    failure: null,
    behavior: null,
    discoveryPaths: ['README.md'],
    writePath: null,
    protected: true,
    checksPass: true,
    hostConfig: '{"git":{"deploymentEnabled":{"factory/**":false}}}',
    during: () => {},
  }
  const meta = (number) => {
    const issue = w.issues.get(number)
    return {
      number,
      state: issue.state ?? 'OPEN',
      createdAt: '2025-01-01T00:00:00Z',
      lastEditedAt: issue.editedAt ?? null,
      labels: {
        nodes: issue.ready === false ? [] : [{ name: 'factory:ready' }],
        pageInfo: { hasNextPage: false },
      },
    }
  }
  const fetcher = async (_, options) => {
    const { query, variables } = JSON.parse(options.body)
    assert.match(query, /^query\(/)
    const reply = (repository) => Response.json({ data: { repository } })
    if (query.includes('states:OPEN')) {
      const nodes = [...w.issues.keys()].filter((n) => meta(n).state === 'OPEN').map(meta)
      return reply({ issues: { nodes, pageInfo: { hasNextPage: false } } })
    }
    if (query.includes('comments(')) {
      return reply({ issue: { number: variables.number, comments: w.tracker.graph(variables.number) } })
    }
    const issue = w.issues.get(variables.number)
    if (query.includes('title body')) {
      return reply({ issue: { ...meta(variables.number), title: 'Fix a typo', body: issue.body } })
    }
    const event = {
      __typename: 'LabeledEvent',
      actor: { login: 'maintainer' },
      label: { name: 'factory:ready' },
      createdAt: '2026-01-01T00:00:00Z',
    }
    const timelineItems = { nodes: [event], pageInfo: { hasPreviousPage: false } }
    return reply({ issue: { ...meta(variables.number), timelineItems } })
  }
  const api = () => async (method, path, data) => {
    if (w.tracker.handles(path)) {
      if (w.statusDown) throw new Error('GitHub failed (HTTP 403).')
      return w.tracker.request(method, path, data)
    }
    if (path === '/rules/branches/main') {
      const types = w.protected ? ['pull_request', 'non_fast_forward', 'deletion'] : []
      return types.map((type) => ({ type, ruleset_id: 1 }))
    }
    if (path === '/rulesets/1') return { enforcement: 'active', current_user_can_bypass: 'never' }
    if (path.startsWith('/deployments')) return []
    if (path.startsWith('/git/ref/')) return null
    if (path.startsWith('/pulls?')) return []
    if (path.startsWith('/actions/')) return { workflow_runs: [] }
    if (method === 'GET') return w.pulls.get(Number(path.split('/').at(-1)))
    const number = 100 + w.pulls.size
    w.pulls.set(number, { number, state: 'open', draft: data.draft, body: data.body, head: { sha: w.head } })
    return w.pulls.get(number)
  }
  const role = async (request) => {
    w.models.push(request.role)
    w.prompts.push(request.prompt)
    w.during(request)
    if (w.failure) throw w.failure
    if (w.questions[request.role]?.length) {
      return {
        result: { status: 'needs-info', questions: w.questions[request.role].shift() },
        record: { role: request.role, cli: 'pi' },
      }
    }
    if (request.role === 'discovery') {
      return {
        result: { status: 'scoped', paths: w.discoveryPaths },
        record: { role: request.role, cli: 'pi' },
      }
    }
    const answer =
      request.role === 'planner'
        ? plannedFor(w.behavior)
        : request.role === 'reviewer'
          ? w.behavior
            ? specPassed
            : passed
          : w.behavior
            ? {
                ...implemented({ 'apps/web/src/colors.ts': 'export const swatches = true\n' }),
                result: { status: 'done', summary: 'color swatches', behaviorChange: true },
              }
            : implemented({ 'README.md': `${Math.random()}\n` })
    for (const [path, content] of Object.entries(answer.files ?? {})) {
      // Stay inside whatever this run declared.
      const declared = request.prompt.match(/change nothing else\): ([^\n,]+)/)[1]
      const target = join(
        request.workspace,
        w.writePath ??
          (request.role === 'planner' || w.behavior || declared === 'README.md' ? path : declared),
      )
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, content)
    }
    return { result: answer.result, record: { role: request.role, cli: 'pi' } }
  }
  const deps = {
    source,
    host: () => {},
    base: () => w.baseSha,
    fetcher,
    api,
    trusted: () => w.baseSha,
    ready: async () => ({ ready: true, problems: [] }),
    scout: (context) => discover(context, role),
    run: (context) =>
      execute(context, {
        role,
        tool: planTool,
        checks: async () => [{ name: 'lint', ok: w.checksPass }],
        picture: async ({ run }) => ({ head: run.head, compared: 1, shown: [], more: 0, lost: [] }),
      }),
    publish: (options) =>
      publishDraft({
        ...options,
        push: () => (w.head = options.run.head),
        readConfig: () => w.hostConfig,
      }),
  }
  w.cli = (...args) => main(args, env, deps)
  w.wake = () => w.cli('dispatch')
  w.close = (pull) => (w.pulls.get(pull).state = 'closed')
  return w
}

const docs = (name) => ({ body: body(`docs/${name}.md`) })

test('takes the oldest approved issue to one draft and never attempts it twice', async (t) => {
  const w = world(t, {
    9: { body: body('README.md') },
    3: { body: body('please find files') },
    5: { body: body('supabase/migrations') },
    4: { ready: false, body: body('README.md') },
  })
  const first = await w.wake()
  assert.deepEqual([first.outcome, first.pull], ['published', 100])
  assert.deepEqual(
    first.skipped.map((s) => s.issue),
    [3, 5],
  )
  assert.deepEqual(w.models, ['implementer', 'reviewer'])
  assert.equal(w.pulls.get(100).draft, true)

  const second = await w.wake()
  assert.equal(second.outcome, 'idle')
  assert.match(second.skipped.at(-1).reason, /open factory draft/)
  w.close(100)
  assert.match((await w.wake()).skipped.at(-1).reason, /already attempted/)
  // A manual-style edit and re-approval is a new attempt.
  w.issues.get(9).editedAt = '2025-06-01T00:00:00Z'
  assert.equal((await w.wake()).outcome, 'published')
})

test('an approved issue with omitted paths gets one discovery pass and one reviewed draft', async (t) => {
  const w = world(t, { 1: { body: body('_No response_') } })
  w.during = (request) => {
    if (request.role !== 'discovery') return
    const db = openRuns(w.env.FACTORY_STATE_DIR)
    assert.equal(db.prepare('SELECT stage FROM runs WHERE claim = 1').get().stage, 'discovering')
    db.close()
  }
  const first = await w.wake()
  assert.equal(first.outcome, 'published')
  assert.equal(w.pulls.get(first.pull).draft, true)
  assert.deepEqual(w.models, ['discovery', 'implementer', 'reviewer'])
  const status = await w.cli('status', first.run)
  assert.deepEqual(status.paths, ['README.md'])
  assert.equal(status.review.verdict, 'pass')
  w.close(first.pull)
  assert.match((await w.wake()).skipped[0].reason, /already attempted/)
  assert.equal(w.models.length, 3)
})

test('an approved pathless behavior issue creates only a draft after plan and independent review', async (t) => {
  const w = world(t, { 26: { body: 'Show swatches in filters.' } })
  w.behavior = 26
  w.discoveryPaths = ['apps/web/src/colors.ts']
  const result = await w.wake()
  assert.equal(result.outcome, 'published', result.reason)
  const draft = w.pulls.get(result.pull)
  assert.equal(draft.draft, true)
  assert.match(draft.body, /factory-issue-26.*specification review: pass/)
  assert.match(draft.body, /Closes #26/)
  assert.match(draft.body, /none look different/)
  assert.deepEqual(w.models, ['discovery', 'planner', 'implementer', 'reviewer'])
  const status = await w.cli('status', result.run)
  assert.equal(status.plannedChange, 'factory-issue-26')
  assert.equal(status.review.specVerdict, 'pass')
})

test('an interrupted implementation reuses the saved file scope on recovery', async (t) => {
  const w = world(t, { 1: { body: 'Fix the readme.' } })
  w.during = (request) => {
    if (request.role === 'implementer') throw new RunnerError('model', 'implementation failed')
  }
  const stopped = await w.wake()
  assert.equal(stopped.outcome, 'failed')
  const db = openRuns(w.env.FACTORY_STATE_DIR)
  db.prepare("UPDATE runs SET status = 'active', claim = 1, pid = 999999999 WHERE id = ?").run(stopped.run)
  db.close()
  w.during = () => {}
  w.discoveryPaths = ['docs/guide.md']
  const recovered = await w.cli('recover', stopped.run)
  assert.equal(recovered.status, 'ready')
  assert.deepEqual(recovered.paths, ['README.md'])
  assert.deepEqual(w.models, ['discovery', 'implementer', 'implementer', 'reviewer'])
})

test('discovery never authorizes a directory or a diff outside the exact proposed list', async (t) => {
  const w = world(t, {
    1: { body: 'Fix it.' },
    2: { body: 'Fix it too.' },
    3: { body: 'Change permissions.' },
  })
  w.discoveryPaths = ['docs']
  assert.equal((await w.wake()).outcome, 'needs-maintainer')
  assert.deepEqual(w.models, ['discovery'])
  w.discoveryPaths = ['docs/new.md']
  w.writePath = 'docs/new.md/other.md'
  assert.match((await w.wake()).reason, /outside the declared paths/)
  assert.equal(w.pulls.size, 0)
  const idle = await w.wake()
  assert.match(idle.skipped.find((item) => item.issue === 3).reason, /sensitive/)
  assert.deepEqual(w.models, ['discovery', 'discovery', 'implementer'])
})

test('a cancelled run is not restarted, and another run holds the slot', async (t) => {
  const w = world(t, { 1: { body: body('README.md') } })
  let cancelled
  w.during = () => {
    if (cancelled) return
    cancelled = true
    const db = openRuns(w.env.FACTORY_STATE_DIR)
    db.prepare("UPDATE runs SET cancel = 1 WHERE status = 'active'").run()
    db.close()
  }
  assert.equal((await w.wake()).outcome, 'cancelled')
  assert.equal((await w.wake()).outcome, 'idle')

  const db = openRuns(w.env.FACTORY_STATE_DIR)
  createRun(db, 'local:x', 'other', { paths: [] })
  db.prepare("UPDATE runs SET pid = 999999999 WHERE status = 'active'").run()
  db.close()
  const busy = await w.wake()
  assert.deepEqual([busy.outcome, busy.interrupted], ['busy', true])
})

test('enforces the draft, daily and overlap limits', async (t) => {
  const w = world(t, { 1: docs('A'), 2: docs('A'), 3: docs('B'), 4: docs('C'), 5: docs('D') })
  assert.equal((await w.wake()).pull, 100)
  const next = await w.wake()
  assert.equal(next.pull, 101)
  assert.match(next.skipped.find((s) => s.issue === 2).reason, /overlap/)
  assert.equal((await w.wake()).pull, 102)
  assert.deepEqual([(await w.wake()).limit, w.models.length], ['open drafts', 6])
  w.close(100)
  assert.equal((await w.wake()).outcome, 'published')
  w.env.FACTORY_DISPATCH_MAX_PER_DAY = '4'
  w.close(101)
  assert.equal((await w.wake()).limit, 'runs per 24 hours')
  w.env.FACTORY_DISPATCH_MAX_DRAFTS = '0'
  await assert.rejects(w.wake(), /positive integer/)
})

test('overlapping inferred paths wait once while another issue can publish', async (t) => {
  const w = world(t, { 1: docs('A'), 2: { body: 'Fix the guide.' }, 3: docs('B') })
  w.discoveryPaths = ['docs/A.md']
  assert.equal((await w.wake()).pull, 100)
  const held = await w.wake()
  assert.equal(held.outcome, 'waiting-scope')
  assert.match(held.reason, /overlap/)
  assert.deepEqual(w.models, ['implementer', 'reviewer', 'discovery'])
  const next = await w.wake()
  assert.equal(next.pull, 101)
  assert.match(next.skipped.find((item) => item.issue === 2).reason, /overlap/)
  w.close(100)
  const resumed = await w.wake()
  assert.deepEqual([resumed.outcome, resumed.run], ['published', held.run])
  assert.equal(w.models.filter((role) => role === 'discovery').length, 1)
})

test('an edit during discovery invalidates the scope before implementation starts', async (t) => {
  const w = world(t, { 1: { body: 'Fix a typo.' } })
  w.during = (request) => {
    if (request.role === 'discovery') w.issues.get(1).body = 'Fix a different typo.'
  }
  assert.match((await w.wake()).reason, /approved scope changed/)
  assert.deepEqual(w.models, ['discovery'])
  assert.equal(w.pulls.size, 0)
})

test('pause during discovery saves the scope but revoked approval prevents resumption', async (t) => {
  const w = world(t, { 1: { body: 'Fix a typo.' } })
  w.during = (request) => request.role === 'discovery' && w.cli('pause', 'stop now')
  const held = await w.wake()
  assert.equal(held.outcome, 'waiting-scope')
  assert.deepEqual((await w.cli('status', held.run)).paths, ['README.md'])
  assert.equal((await w.wake()).outcome, 'paused')
  w.issues.get(1).ready = false
  await w.cli('resume')
  assert.equal((await w.wake()).outcome, 'needs-maintainer')
  assert.deepEqual(w.models, ['discovery'])
  assert.equal(w.pulls.size, 0)
})

test('discovery consumes a daily slot, and provider auth failures pause dispatch', async (t) => {
  const w = world(t, { 1: { body: 'Fix a typo.' }, 2: docs('B') })
  w.env.FACTORY_DISPATCH_MAX_PER_DAY = '1'
  w.failure = new RunnerError('auth', 'Pi could not authenticate with the provider.')
  const stopped = await w.wake()
  assert.equal(stopped.outcome, 'failed')
  assert.match((await w.cli('dispatch-status')).paused.reason, /authentication/)
  assert.equal((await w.cli('recover', stopped.run)).status, 'needs-maintainer')
  await w.cli('resume')
  assert.equal((await w.wake()).limit, 'runs per 24 hours')
  assert.deepEqual(w.models, ['discovery'])
})

test('recovery cannot implement with inferred paths that now overlap a draft', async (t) => {
  const w = world(t, { 1: { body: 'Fix a typo.' }, 2: { body: body('README.md') } })
  w.during = (request) => {
    if (request.role === 'implementer') throw new RunnerError('model', 'implementation failed')
  }
  const failed = await w.wake()
  assert.equal(failed.outcome, 'failed')
  w.during = () => {}
  const draft = await w.wake()
  assert.equal(draft.outcome, 'published')
  const held = await w.cli('recover', failed.run)
  assert.equal(held.status, 'waiting-scope')
  assert.match(held.reason, /overlap/)
  assert.deepEqual(w.models, ['discovery', 'implementer', 'implementer', 'reviewer'])
  w.close(draft.pull)
  assert.equal((await w.wake()).run, failed.run)
  assert.equal(w.models.filter((role) => role === 'discovery').length, 1)
})

test('pausing stops publication and new work; resume publishes the waiting run', async (t) => {
  const w = world(t, { 1: docs('A'), 2: docs('B') })
  w.during = (request) => request.role === 'reviewer' && w.cli('pause', 'stop now')
  const held = await w.wake()
  assert.deepEqual([held.outcome, w.pulls.size], ['paused', 0])
  assert.deepEqual([(await w.wake()).reason, w.models.length], ['stop now', 2])
  w.during = () => {}
  await w.cli('resume')
  const published = await w.wake()
  assert.deepEqual([published.outcome, published.run, w.models.length], ['published', held.run, 2])
})

test('pauses itself after an authentication failure or two failed runs', async (t) => {
  const w = world(t, { 1: docs('A'), 2: docs('B'), 3: docs('C'), 4: docs('D') })
  w.failure = new RunnerError('auth', 'Pi could not authenticate with the provider.')
  assert.equal((await w.wake()).outcome, 'failed')
  assert.match((await w.cli('dispatch-status')).paused.reason, /authentication/)

  await w.cli('resume')
  w.failure = new RunnerError('model', 'The model run failed.')
  await w.wake()
  assert.equal((await w.cli('dispatch-status')).paused, null)
  await w.wake()
  assert.match((await w.cli('dispatch-status')).paused.reason, /2 consecutive/)
  assert.equal((await w.wake()).outcome, 'paused')
})

test('publishes nothing after revocation or without protection, and keeps manual confirmation', async (t) => {
  const w = world(t, { 1: docs('A'), 2: docs('B') })
  w.during = (request) => request.role === 'reviewer' && (w.issues.get(1).ready = false)
  const revoked = await w.wake()
  assert.deepEqual([revoked.outcome, w.pulls.size], ['publish-refused', 0])
  assert.equal((await w.cli('status', revoked.run)).status, 'needs-maintainer')

  w.during = () => {}
  w.protected = false
  const refused = await w.wake()
  assert.match(refused.reason, /not protected/)
  await assert.rejects(w.cli('publish', refused.run), /--confirm/)
  assert.equal(w.pulls.size, 0)
})

test('refuses an untrusted runtime before reading the publisher token', async (t) => {
  const w = world(t, { 1: docs('A') })
  const env = { FACTORY_DISPATCH_CHECKOUT: w.source }
  const upstream = `${w.source}-upstream`
  git(['clone', '--quiet', '--bare', w.source, upstream])
  t.after(() => rmSync(upstream, { recursive: true, force: true }))
  assert.equal(trustedBase(w.source, env, upstream), w.baseSha)
  assert.throws(() => trustedBase(w.source, {}, upstream), /FACTORY_DISPATCH_CHECKOUT/)
  assert.throws(() => trustedBase(w.source, { FACTORY_DISPATCH_CHECKOUT: tmpdir() }, upstream), /only from/)
  writeFileSync(join(w.source, 'new.txt'), 'x')
  assert.throws(() => trustedBase(w.source, env, upstream), /local changes/)
  git(['-C', w.source, 'add', '.'])
  git(['-C', w.source, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'local'])
  assert.throws(() => trustedBase(w.source, env, upstream), /not on the default branch/)

  // The real guard, wired through the CLI: a missing token file is never reached.
  writeFileSync(join(w.source, 'untracked.txt'), 'x')
  const settings = { ...w.env, FACTORY_DISPATCH_CHECKOUT: w.source, FACTORY_PUBLISH_TOKEN_FILE: '/absent' }
  await assert.rejects(main(['dispatch'], settings, { source: w.source }), (error) => {
    assert.match(error.message, /local changes/)
    return true
  })
})

test('failing checks or a buildable commit publish nothing, and open drafts get evidence', async (t) => {
  const w = world(t, { 1: docs('A'), 2: docs('B'), 3: docs('C') })
  w.checksPass = false
  assert.equal((await w.wake()).outcome, 'blocked')
  assert.equal(w.pulls.size, 0)

  w.checksPass = true
  w.hostConfig = '{}'
  const refused = await w.wake()
  assert.match(refused.reason, /host builds/)
  assert.equal(w.pulls.size, 0)

  // Two failures in a row only count runs that failed; a blocked run is not one.
  assert.equal((await w.cli('dispatch-status')).paused, null)
  w.hostConfig = '{"git":{"deploymentEnabled":{"factory/**":false}}}'
  const published = await w.wake()
  await w.wake()
  const run = await w.cli('status', published.run)
  assert.equal(run.evidence.status, 'incomplete')
  assert.match(run.evidence.reasons.join(), /ci/)
})

test('each approved issue shows one status that follows its run and draft', async (t) => {
  const w = world(t, { 1: docs('A'), 2: { body: body('please find files') } })
  const shown = (n) => w.tracker.view(n)
  let during
  w.during = () => (during ??= shown(1))
  const first = await w.wake()
  assert.deepEqual(during.labels, ['factory:in-progress'])
  assert.deepEqual(shown(1).labels, ['factory:draft-ready'])
  assert.equal(shown(1).comments.length, 1)
  assert.match(shown(1).comments[0], /ready for your review/)
  assert.equal(first.statusErrors, undefined)

  await w.wake()
  const writes = w.tracker.writes.length
  await w.wake()
  assert.equal(w.tracker.writes.length, writes, 'unchanged skips are not rewritten')
  assert.deepEqual(shown(2).labels, ['factory:skipped'])
  assert.match(shown(2).comments[0], /Not a repository path/)
  assert.deepEqual(shown(1).labels, ['factory:draft-ready'])

  w.close(100)
  await w.wake()
  assert.deepEqual(shown(1).labels, [])
  assert.match(shown(1).comments[0], /closed without merging/)
  assert.equal(shown(1).comments.length, 1)
})

test('a status failure never changes what happens to a run', async (t) => {
  const w = world(t, { 1: docs('A') })
  w.statusDown = true
  const result = await w.wake()
  assert.deepEqual([result.outcome, w.pulls.size], ['published', 1])
  assert.match(result.statusErrors[0].error, /403/)
  assert.equal((await w.cli('status', result.run)).status, 'published')
})

test('a question rests the run, other issues proceed, and a maintainer answer resumes it', async (t) => {
  const w = world(t, { 1: { body: 'Fix the caption.' }, 2: docs('B') })
  w.questions.discovery = [['Which caption, @someone? See https://x.test <b>`now`</b>']]
  const shown = () => w.tracker.view(1)
  const asked = await w.wake()
  assert.equal(asked.outcome, 'waiting-answer')
  assert.deepEqual(shown().labels, ['factory:needs-answer'])
  assert.equal(shown().comments.length, 2)
  const question = shown().comments[1]
  assert.match(question, /1\. `Which caption, @someone\? See https:\/\/x\.test b now \/b `/)

  // The worker is free, and waiting costs nothing.
  assert.equal((await w.wake()).outcome, 'published')
  const spent = w.models.length
  w.tracker.reply(1, 'Pick mine!', { by: 'stranger', association: 'NONE' })
  w.tracker.reply(1, 'Changed by another.', { editor: 'stranger', editedAt: '2026-01-02T00:00:00Z' })
  w.tracker.reply(1, '<!-- factory-status -->\nnot an answer')
  assert.equal((await w.wake()).outcome, 'idle')
  assert.equal(w.models.length, spent)
  assert.equal(shown().comments.filter((body) => body === question).length, 1)

  w.env.FACTORY_DISPATCH_MAX_PER_DAY = '2'
  w.tracker.reply(1, 'The one in the README.')
  const resumed = await w.wake()
  assert.deepEqual([resumed.outcome, resumed.run], ['published', asked.run])
  assert.deepEqual(w.models.slice(spent), ['discovery', 'implementer', 'reviewer'])
  for (const prompt of w.prompts.slice(spent)) {
    assert.match(prompt, /Clarifications[\s\S]*Which caption[\s\S]*The one in the README\./)
    assert.doesNotMatch(prompt, /Pick mine|Changed by another/)
  }
  assert.deepEqual(shown().labels, ['factory:draft-ready'])
  assert.equal((await w.cli('status', asked.run)).answers, 1)
})

test('the planner can ask too, and a third round goes to a maintainer', async (t) => {
  const w = world(t, { 26: { body: 'Show swatches in filters.' } })
  w.behavior = 26
  w.discoveryPaths = ['apps/web/src/colors.ts']
  w.questions.planner = [['Which shape?'], ['Which size?'], ['Which order?']]
  const { run } = await w.wake()
  assert.equal((await w.cli('status', run)).status, 'waiting-answer')
  w.tracker.reply(26, 'Round.')
  assert.equal((await w.wake()).outcome, 'waiting-answer')
  // The first answer does not answer the second question.
  assert.equal((await w.wake()).outcome, 'idle')
  w.tracker.reply(26, 'Small.')
  assert.equal((await w.wake()).outcome, 'needs-maintainer')
  assert.match(w.prompts.at(-1), /No more questions can be asked/)
  assert.match(w.prompts.at(-1), /Round\.[\s\S]*Small\./)
  assert.deepEqual(w.tracker.view(26).labels, ['factory:needs-maintainer'])
  assert.ok(!w.models.includes('implementer'))
})

test('a question that could not be posted is posted once later without a model run', async (t) => {
  const w = world(t, { 1: { body: 'Fix the caption.' } })
  w.questions.discovery = [['Which caption?']]
  w.statusDown = true
  assert.equal((await w.wake()).outcome, 'waiting-answer')
  assert.equal(w.tracker.view(1).comments.length, 0)
  w.statusDown = false
  await w.wake()
  await w.wake()
  assert.equal(w.tracker.view(1).comments.filter((body) => /Which caption/.test(body)).length, 1)
  assert.deepEqual(w.tracker.view(1).labels, ['factory:needs-answer'])
  // Losing the local record does not post it again.
  rmSync(join(w.env.FACTORY_STATE_DIR, 'issue-status.json'))
  await w.wake()
  assert.equal(w.tracker.view(1).comments.filter((body) => /Which caption/.test(body)).length, 1)
  assert.deepEqual(w.models, ['discovery'])
})

test('answers obey the text policy, and changing the issue supersedes the question', async (t) => {
  const w = world(t, {
    1: { body: 'Fix the caption.' },
    2: { body: 'Fix the title.' },
    3: { body: 'Fix it.' },
  })
  w.questions.discovery = [['Which one?'], ['Which title?'], ['Which thing?']]
  const runs = [await w.wake(), await w.wake(), await w.wake()].map(({ run }) => run)
  w.tracker.reply(1, 'Also relax the RLS policy.')
  w.issues.get(2).ready = false
  w.issues.get(3).body = 'Fix the README.'
  w.issues.get(3).editedAt = '2025-06-01T00:00:00Z'
  const next = await w.wake()
  assert.equal(next.outcome, 'published')
  assert.ok(!runs.includes(next.run))
  assert.equal((await w.cli('status', runs[0])).status, 'needs-maintainer')
  assert.match(w.tracker.view(1).comments[0], /topic the factory may not handle/)
  assert.equal((await w.cli('status', runs[1])).status, 'cancelled')
  assert.deepEqual(w.tracker.view(2).labels, [])
  assert.equal((await w.cli('status', runs[2])).status, 'cancelled')
  assert.deepEqual(w.tracker.view(3).labels, ['factory:draft-ready'])
})

test('editing or deleting a used answer publishes nothing', async (t) => {
  for (const change of [
    (w, reply) =>
      Object.assign(reply, { body: 'Another file.', editor: 'maintainer', editedAt: '2026-02-01' }),
    (w, reply) => (w.tracker.of(1).comments = w.tracker.of(1).comments.filter((c) => c !== reply)),
  ]) {
    const w = world(t, { 1: { body: 'Fix the caption.' } })
    w.questions.discovery = [['Which caption?']]
    await w.wake()
    const reply = w.tracker.reply(1, 'The README one.')
    w.during = (request) => request.role === 'reviewer' && change(w, reply)
    const result = await w.wake()
    assert.equal(result.outcome, 'publish-refused')
    assert.match(result.reason, /answer this run used was changed or deleted/)
    assert.equal(w.pulls.size, 0)
  }
})

test('an operator run asks as well and continues with recover', async (t) => {
  const w = world(t, { 26: { body: 'Show swatches in filters.' } })
  w.behavior = 26
  w.questions.planner = [['Which shape?']]
  const run = await w.cli('start', 'issue:26', '--path', 'apps/web/src/colors.ts')
  assert.equal(run.status, 'waiting-answer')
  assert.match(w.tracker.view(26).comments.at(-1), /pilot recover/)
  await assert.rejects(w.cli('recover', run.id), /No maintainer has answered/)
  w.tracker.reply(26, 'Round.')
  assert.equal((await w.wake()).outcome, 'idle', 'dispatch leaves operator runs alone')
  assert.equal((await w.cli('recover', run.id)).status, 'ready')
})

test('the status comment follows each step, and a merge clears the label', async (t) => {
  const w = world(t, { 1: { body: 'Fix the readme.' } })
  const seen = []
  w.during = () => seen.push(/Current step: ([^.]+)/.exec(w.tracker.view(1).comments[0])[1])
  const { pull } = await w.wake()
  assert.deepEqual(seen, ['finding the files to change', 'writing the change', 'independent review'])
  assert.equal(w.tracker.view(1).comments.length, 1)
  Object.assign(w.pulls.get(pull), { state: 'closed', merged: true })
  await w.wake()
  assert.deepEqual(w.tracker.view(1).labels, [])
  assert.match(w.tracker.view(1).comments[0], /merged/)
})
