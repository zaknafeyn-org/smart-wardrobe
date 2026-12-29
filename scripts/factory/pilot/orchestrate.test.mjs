import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { implemented, passed } from './fixtures/answers.mjs'
import { git } from './git.mjs'
import { execute } from './orchestrate.mjs'
import { RunnerError } from './runner.mjs'
import { createRun, getRun, openRuns, recover } from './runs.mjs'

function fixture(t, { implementer = 'openai', change = null } = {}) {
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
  const run = createRun(db, 'local:x', 'hash', {
    text: 'Fix a typo',
    paths: ['docs'],
    baseSha,
    implementer,
    change,
  })
  const calls = []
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
    checks: async () => [{ name: 'lint', ok: checksOk, detail: '' }],
  })
  return { db, context, calls, script, id: run.id, go: (...args) => execute(context, script(...args)) }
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
  const failing = await fixture(t).go({ implementer: [implemented()], reviewer: [passed] }, false)
  assert.deepEqual([failing.status, failing.reason], ['blocked', 'lint failed'])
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
