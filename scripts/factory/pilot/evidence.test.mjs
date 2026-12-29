import assert from 'node:assert/strict'
import { test } from 'node:test'
import { repository } from '../github.mjs'
import { githubApi } from './broker.mjs'
import { evaluate, verify } from './evidence.mjs'

const head = 'a'.repeat(40)
const run = {
  head,
  implementer: 'openai',
  pull: { number: 3 },
  review: { head, provider: 'anthropic', verdict: 'pass', findings: [] },
  checks: { head, results: [{ name: 'lint', ok: true }] },
}
const pull = { state: 'open', head: { sha: head } }
const ci = {
  path: '.github/workflows/ci.yml',
  event: 'pull_request',
  head_sha: head,
  head_repository: { full_name: repository },
  status: 'completed',
  conclusion: 'success',
  run_number: 1,
  run_attempt: 1,
}
const reasons = (changed = {}, prChanged = {}, runs = [ci]) =>
  evaluate({ ...run, ...changed }, { ...pull, ...prChanged }, runs).reasons.join('; ')

test('verified only with review, acceptance and trusted ci for the current head', async () => {
  assert.equal(evaluate(run, pull, [ci]).status, 'verified')
  assert.match(
    reasons({}, { head: { sha: 'b'.repeat(40) } }),
    /head changed.*no independent review.*no trusted ci/,
  )
  assert.match(reasons({ review: undefined }), /no independent review/)
  assert.match(reasons({ review: { ...run.review, provider: 'openai' } }), /no independent review/)
  const blocker = [{ severity: 'blocker', message: 'x' }]
  assert.match(reasons({ review: { ...run.review, findings: blocker } }), /blockers/)
  assert.match(reasons({ checks: undefined }), /no acceptance/)
  assert.match(reasons({ checks: { head, results: [{ name: 'unit', ok: false }] } }), /unit failed/)
  for (const wrong of [
    { path: '.github/workflows/other.yml' },
    { event: 'push' },
    { head_sha: 'b'.repeat(40) },
    { head_repository: { full_name: 'fork/smart-wardrobe' } },
  ]) {
    assert.match(reasons({}, {}, [{ ...ci, ...wrong }]), /no trusted ci/)
  }
  assert.match(reasons({}, {}, [ci, { ...ci, run_number: 2, conclusion: 'failure' }]), /concluded failure/)
  assert.match(reasons({}, {}, [{ ...ci, status: 'in_progress' }]), /not finished/)
  const api = githubApi('t', async (url) =>
    Response.json(url.includes('/pulls/') ? pull : { workflow_runs: [] }),
  )
  assert.match((await verify(run, api)).reasons.join(), /no trusted ci/)
})
