import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { implemented, passed, specPassed } from './fixtures/answers.mjs'
import { plannedFor, planTool } from './fixtures/planning.mjs'
import { git } from './git.mjs'
import { execute } from './orchestrate.mjs'
import { RunnerError } from './runner.mjs'
import { createRun, getRun, openRuns, recover } from './runs.mjs'

function fixture(t, { implementer = 'openai', change = null, selection = 'local:x', paths = ['docs'] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-exec-'))
  const source = join(dir, 'source')
  git(['init', '--quiet', source])
  mkdirSync(join(source, 'docs'))
  writeFileSync(join(source, 'docs/GUIDE.md'), 'Wardobe\n')
  git(['-C', source, 'add', '.'])
  git(['-C', source, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'base'])
  const baseSha = git(['-C', source, 'rev-parse', 'HEAD']).trim()
  const db = openRuns(join(dir, 'state'))
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const run = createRun(db, selection, 'hash', {
    selection,
    text: 'Fix a typo',
    paths,
    baseSha,
    implementer,
    change,
  })
  const calls = []
  const toolCalls = []
  const pictures = []
  const context = { db, id: run.id, directory: join(dir, 'state'), source, env: {} }
  const script = (answers, checksOk = true) => ({
    role: async (request) => {
      calls.push(request)
      const answer = answers[request.role].shift()
      if (answer instanceof Error) throw answer
      if (answer.files) {
        for (const [path, content] of Object.entries(answer.files)) {
          mkdirSync(dirname(join(request.workspace, path)), { recursive: true })
          writeFileSync(join(request.workspace, path), content)
        }
      }
      return { result: answer.result, record: { role: request.role, provider: request.provider, cli: 'pi' } }
    },
    checks: async () => [
      {
        name: 'lint',
        ok: Array.isArray(checksOk) ? checksOk.shift() : checksOk,
        detail: 'scripted lint detail',
      },
    ],
    picture: async ({ run }) => {
      pictures.push(run.head)
      return { head: run.head, unavailable: 'scripted' }
    },
    tool: (work, tool, args) => {
      toolCalls.push([tool, ...args])
      return planTool(work, tool, args)
    },
  })
  return {
    db,
    context,
    calls,
    toolCalls,
    pictures,
    script,
    id: run.id,
    go: (...args) => execute(context, script(...args)),
  }
}

const question = {
  result: { status: 'needs-advice', question: 'Which spelling?', evidence: 'e', options: ['a'] },
}
const advice = { result: { status: 'advice', advice: 'ARCHITECT-ADVICE' } }

for (const [implementer, reviewer] of [
  ['openai', 'anthropic'],
  ['anthropic', 'openai'],
]) {
  test(`${implementer} implements and only ${reviewer} reviews, without seeing its opinions`, async (t) => {
    const { go, calls } = fixture(t, { implementer })
    const run = await go({ implementer: [question, implemented()], architect: [advice], reviewer: [passed] })
    assert.equal(run.status, 'ready')
    assert.equal(run.review.provider, reviewer)
    assert.equal(run.review.head, run.head)
    assert.deepEqual(
      calls.map((call) => [call.role, call.provider]),
      [
        ['implementer', implementer],
        ['architect', implementer],
        ['implementer', implementer],
        ['reviewer', reviewer],
      ],
    )
    assert.match(calls[2].prompt, /ARCHITECT-ADVICE/)
    assert.doesNotMatch(calls[3].prompt, /ARCHITECT-ADVICE|IMPLEMENTER-SUMMARY/)
    assert.match(calls[3].prompt, /\+Wardrobe/)
  })
}

test('an issue can implement behavior only with its validated, frozen OpenSpec change', async (t) => {
  const options = { selection: 'issue:26', paths: ['apps/web/src/colors.ts'] }
  const behavior = {
    ...implemented({ 'apps/web/src/colors.ts': 'export const swatches = true\n' }),
    result: { status: 'done', summary: 'swatches', behaviorChange: true },
  }
  const { go, calls } = fixture(t, options)
  const run = await go({ planner: [plannedFor(26)], implementer: [behavior], reviewer: [specPassed] })
  assert.equal(run.status, 'ready', run.reason)
  assert.equal(run.plan.name, 'factory-issue-26')
  assert.equal(calls[0].provider, calls[1].provider)
  assert.notEqual(calls[0].provider, calls[2].provider)
  assert.match(calls[1].prompt, /files are frozen/)

  const noPlan = await fixture(t, options).go({
    planner: [{ result: { status: 'unchanged' } }],
    implementer: [behavior],
  })
  assert.equal(noPlan.status, 'needs-maintainer')
  assert.match(noPlan.reason, /accepted OpenSpec/)

  for (const [file, reason] of [
    ['openspec/changes/factory-issue-26/proposal.md', /changed the frozen/],
    ['openspec/specs/wardrobe/spec.md', /not low risk/],
    ['apps/web/src/auth.ts', /sensitive area/],
  ]) {
    const stopped = await fixture(t, options).go({
      planner: [plannedFor(26)],
      implementer: [{ ...behavior, files: { ...behavior.files, [file]: 'unapproved contents\n' } }],
    })
    assert.equal(stopped.status, 'needs-maintainer')
    assert.match(stopped.reason, reason)
  }
})

test('the reviewer blocks an overreaching proposal and cannot omit the specification verdict', async (t) => {
  const options = { selection: 'issue:26', paths: ['apps/web/src/colors.ts'] }
  const behavior = implemented({ 'apps/web/src/colors.ts': 'export const swatches = true\n' })
  const overreach = {
    result: {
      ...specPassed.result,
      specVerdict: 'block',
      findings: [{ severity: 'blocker', message: 'Unrequested redesign' }],
    },
  }
  for (const review of [overreach, passed]) {
    const { go, calls } = fixture(t, options)
    const result = await go({ planner: [plannedFor(26)], implementer: [behavior], reviewer: [review] })
    assert.equal(result.status, 'blocked')
    assert.equal(result.checks, undefined)
    assert.match(calls[2].prompt, /Review the generated proposal and deltas against the approved issue/)
    assert.match(calls[2].prompt, /Filters SHALL show color swatches/)
    assert.match(calls[2].prompt, /export const swatches/)
  }
})

test('the advisory budget and architect escalation hand the run to a maintainer', async (t) => {
  const spent = await fixture(t).go({ implementer: [question, question], architect: [advice] })
  assert.deepEqual([spent.status, spent.head], ['needs-maintainer', undefined])
  assert.match(spent.reason, /budget/)
  const escalated = await fixture(t).go({
    implementer: [question],
    architect: [{ result: { status: 'escalate', reason: 'Product decision' } }],
  })
  assert.deepEqual([escalated.status, escalated.reason], ['needs-maintainer', 'Product decision'])
})

test('diff policy, review blockers and failing checks never produce a ready run', async (t) => {
  const wide = await fixture(t).go({ implementer: [implemented({ 'package.json': '{}' })] })
  assert.equal(wide.status, 'needs-maintainer')
  assert.match(wide.reason, /not low risk/)
  const behaviour = await fixture(t).go({
    implementer: [{ ...implemented(), result: { status: 'done', summary: 's', behaviorChange: true } }],
  })
  assert.match(behaviour.reason, /OpenSpec/)
  const blocker = { result: { ...passed.result, findings: [{ severity: 'blocker', message: 'wrong' }] } }
  const blocked = await fixture(t).go({ implementer: [implemented()], reviewer: [blocker] })
  assert.deepEqual([blocked.status, blocked.checks], ['blocked', undefined])
  const failing = await fixture(t).go(
    {
      implementer: [implemented(), implemented({ 'docs/GUIDE.md': 'Second try\n' })],
      reviewer: [passed, passed],
    },
    false,
  )
  assert.deepEqual([failing.status, failing.reason], ['blocked', 'lint failed'])
})

test('one repair formats the changed files, commits directly on base and rechecks the new head', async (t) => {
  const { go, calls, toolCalls, context } = fixture(t)
  const run = await go(
    {
      implementer: [implemented(), implemented({ 'docs/GUIDE.md': 'Fixed format\n' })],
      reviewer: [passed, passed],
    },
    [false, true],
  )
  assert.equal(run.status, 'ready', run.reason)
  assert.notEqual(run.repairFrom, run.head)
  assert.equal(run.head, run.review.head)
  assert.equal(run.head, run.checks.head)
  const repo = join(context.directory, 'pilot', 'runs', run.id, 'implement', 'repo.git')
  assert.equal(git([`--git-dir=${repo}`, 'rev-parse', `${run.head}^`]).trim(), run.baseSha)
  assert.deepEqual(
    calls.map(({ role }) => role),
    ['implementer', 'reviewer', 'implementer', 'reviewer'],
  )
  assert.match(calls[2].prompt, /scripted lint detail/)
  assert.doesNotMatch(calls[3].prompt, /scripted lint detail/)
  assert.deepEqual(toolCalls, [
    ['prettier', '--write', '--ignore-unknown', '--', 'docs/GUIDE.md'],
    ['prettier', '--write', '--ignore-unknown', '--', 'docs/GUIDE.md'],
  ])
})

test('recovery cannot repeat a repair, but resumes verification of a saved repair', async (t) => {
  const stopped = fixture(t)
  const failed = await stopped.go(
    { implementer: [implemented(), new Error('interrupted repair')], reviewer: [passed] },
    false,
  )
  assert.equal(failed.status, 'failed')
  assert.equal(failed.repairFrom, failed.head)
  recover(stopped.db, stopped.id)
  assert.match((await stopped.go({})).reason, /single repair round was interrupted/)
  assert.equal(stopped.calls.length, 3)

  const saved = fixture(t)
  const after = await saved.go(
    {
      implementer: [implemented(), implemented({ 'docs/GUIDE.md': 'Repaired\n' })],
      reviewer: [passed, new Error('interrupted review')],
    },
    false,
  )
  assert.equal(after.status, 'failed')
  assert.notEqual(after.repairFrom, after.head)
  recover(saved.db, saved.id)
  const done = await saved.go({ reviewer: [passed] })
  assert.equal(done.status, 'ready')
  assert.equal(done.head, after.head)
  assert.equal(done.checks.head, after.head)
  assert.equal(saved.calls.filter(({ role }) => role === 'implementer').length, 2)
})

test('a reviewer-found behavior change escalates, also after an interrupted run resumes', async (t) => {
  const behaviour = { result: { ...passed.result, behaviorChange: true } }
  const { go, db, id } = fixture(t)
  const first = await go({ implementer: [implemented()], reviewer: [behaviour] })
  assert.equal(first.status, 'needs-maintainer')
  // As if the worker had died right after saving the review.
  db.prepare("UPDATE runs SET status = 'failed' WHERE id = ?").run(id)
  recover(db, id)
  const resumed = await go({})
  assert.equal(resumed.status, 'needs-maintainer')
  assert.match(resumed.reason, /behavior change/)
})

test('an unavailable reviewer provider fails visibly and recovery resumes from the commit', async (t) => {
  const { go, db, id, calls } = fixture(t)
  const failed = await go({
    implementer: [implemented()],
    reviewer: [new RunnerError('auth', 'Pi could not authenticate with the provider.')],
  })
  assert.equal(failed.status, 'failed')
  assert.match(failed.reason, /^auth:/)
  assert.equal(failed.review, undefined)
  recover(db, id)
  const resumed = await go({ reviewer: [passed] })
  assert.equal(resumed.status, 'ready')
  assert.equal(resumed.head, failed.head)
  assert.equal(calls.filter((call) => call.role === 'implementer').length, 1)
  assert.equal(getRun(db, id).review.provider, 'anthropic')
})

test('pictures are taken once, after passing checks, and only for interface code', async (t) => {
  const web = { paths: ['apps/web/src'] }
  const answers = () => ({
    implementer: [implemented({ 'apps/web/src/a.ts': 'export const a = 1\n' })],
    reviewer: [passed],
  })
  const shown = fixture(t, web)
  const run = await shown.go(answers())
  assert.equal(run.status, 'ready')
  assert.deepEqual(shown.pictures, [run.head])
  assert.equal(run.screens.unavailable, 'scripted')

  const failing = fixture(t, web)
  const again = answers()
  again.implementer.push(implemented({ 'apps/web/src/a.ts': 'export const a = 2\n' }))
  again.reviewer.push(passed)
  assert.equal((await failing.go(again, false)).status, 'blocked')
  assert.deepEqual(failing.pictures, [])

  const documentation = fixture(t)
  assert.equal((await documentation.go({ implementer: [implemented()], reviewer: [passed] })).status, 'ready')
  assert.deepEqual(documentation.pictures, [])
})
