import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { checkHostBuilds, checkProtection, githubApi, publishDraft } from './broker.mjs'
import { scenes } from './scenes.mjs'

const head = 'a'.repeat(40)
const quiet = JSON.stringify({ git: { deploymentEnabled: { 'factory/**': false } } })
const run = {
  id: 'run-1',
  status: 'ready',
  selection: 'issue:7',
  implementer: 'openai',
  baseSha: 'b'.repeat(40),
  head,
  review: { head, provider: 'anthropic', model: 'm', cli: 'pi', verdict: 'pass', findings: [] },
  checks: { head, results: [{ name: 'lint', ok: true }] },
}

function remote({
  ref = null,
  pulls = [],
  bypass = 'never',
  rules,
  deployments = [],
  postFails = false,
  lostPost = false,
} = {}) {
  const state = { ref, pulls: [...pulls], calls: [], pushes: 0 }
  const api = githubApi('secret-fixture', async (url, options) => {
    const path = url.split('smart-wardrobe')[1]
    state.calls.push(`${options.method} ${path}`)
    const reply = (value, status = 200) => Response.json(value, { status })
    if (path === '/rules/branches/main') {
      return reply(
        rules ?? ['pull_request', 'non_fast_forward', 'deletion'].map((type) => ({ type, ruleset_id: 1 })),
      )
    }
    if (path === '/rulesets/1') return reply({ enforcement: 'active', current_user_can_bypass: bypass })
    if (path.startsWith('/deployments')) return reply(deployments)
    if (path.startsWith('/git/ref/'))
      return state.ref ? reply({ object: { sha: state.ref } }) : reply({}, 404)
    if (options.method === 'GET') return reply(state.pulls)
    assert.equal(JSON.parse(options.body).draft, true)
    const pull = { number: 3, html_url: 'u', state: 'open', draft: true, head: { sha: head } }
    if (!postFails) state.pulls.push(pull)
    return postFails || lostPost ? reply({}, 502) : reply(pull)
  })
  const publish = (overrides = {}) =>
    publishDraft({
      run,
      confirm: head,
      repoDirectory: '/repo',
      token: 'secret-fixture',
      api,
      authorize: async () => {},
      readConfig: () => quiet,
      push: () => {
        state.pushes++
        state.ref = head
      },
      ...overrides,
    })
  return { state, api, publish }
}

test('creates one draft, then reuses it', async () => {
  const { state, publish } = remote()
  assert.equal((await publish()).number, 3)
  assert.equal((await publish()).number, 3)
  assert.deepEqual([state.pushes, state.pulls.length], [1, 1])
})

test('needs confirmation, current authorization and passing evidence before any write', async () => {
  const { state, publish } = remote()
  await assert.rejects(publish({ confirm: undefined }), /--confirm/)
  await assert.rejects(publish({ confirm: 'c'.repeat(40) }), /--confirm/)
  await assert.rejects(publish({ run: { ...run, status: 'blocked' } }), /not ready/)
  await assert.rejects(publish({ run: { ...run, review: { ...run.review, provider: 'openai' } } }), /review/)
  await assert.rejects(publish({ run: { ...run, checks: { head, results: [] } } }), /Acceptance/)
  await assert.rejects(
    publish({
      authorize: async () => {
        throw new Error('revoked')
      },
    }),
    /revoked/,
  )
  assert.deepEqual([state.pushes, state.calls.length], [0, 0])

  // Revoked between push and draft creation.
  let checks = 0
  await assert.rejects(
    publish({
      authorize: async () => {
        if (checks++) throw new Error('revoked')
      },
    }),
    /revoked/,
  )
  assert.equal(state.pulls.length, 0)
})

test('refuses weak protection, deployments, divergent branches and unexpected PRs', async () => {
  await assert.rejects(checkProtection(remote({ rules: [] }).api), /not protected/)
  await assert.rejects(checkProtection(remote({ bypass: 'always' }).api), /bypass/)
  await assert.rejects(checkProtection(remote({ deployments: [{ id: 1 }] }).api), /deployment/)
  const diverged = remote({ ref: 'c'.repeat(40) })
  await assert.rejects(diverged.publish(), /unexpected commit/)
  assert.equal(diverged.state.pushes, 0)
  const ready = remote({ ref: head, pulls: [{ state: 'open', draft: false, head: { sha: head } }] })
  await assert.rejects(ready.publish(), /unexpected pull request/)
})

test('refuses to push a commit whose host config would build the branch', async () => {
  const rules = (deploymentEnabled) => JSON.stringify({ git: { deploymentEnabled } })
  for (const config of [
    '',
    '{}',
    'not json',
    rules(true),
    rules({ 'factory/**': true }),
    rules({ main: false }),
    rules({ 'factory/**': false, '*/**': true }),
  ]) {
    const { state, publish } = remote()
    await assert.rejects(publish({ readConfig: () => config }), /host builds/)
    assert.deepEqual([state.pushes, state.calls.length], [0, 0])
  }
  checkHostBuilds(rules(false))
  // The repository's own configuration must satisfy the rule.
  checkHostBuilds(readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8'))
})

test('reconciles ambiguous push and create results', async () => {
  const lost = remote({ lostPost: true })
  assert.equal((await lost.publish()).number, 3)
  assert.equal(lost.state.pulls.length, 1)
  const pushed = remote()
  const result = await pushed.publish({
    push: () => {
      pushed.state.ref = head
      throw new Error('connection reset')
    },
  })
  assert.equal(result.number, 3)
  await assert.rejects(remote({ postFails: true }).publish(), /HTTP 502/)
})

test('the broker has no merge, ready, settings or release operation', async () => {
  const api = githubApi('t', async () => assert.fail('must not reach GitHub'))
  for (const [method, path] of [
    ['PUT', '/pulls/3/merge'],
    ['PATCH', '/pulls/3'],
    ['POST', '/releases'],
    ['POST', '/deployments'],
    ['POST', '/actions/workflows/release.yml/dispatches'],
    ['PUT', '/branches/main/protection'],
    ['DELETE', '/git/refs/heads/main'],
  ]) {
    await assert.rejects(api(method, path), /does not allow/)
  }
})

test('pictures go to their own branch before the draft, and never stop it', async () => {
  const commit = 'd'.repeat(40)
  const [{ name }] = scenes
  const screens = { head, commit, compared: 2, shown: [{ name, before: true }], more: 0, lost: [] }
  const attempt = async ({ taken = null, config = () => quiet, fail = false } = {}) => {
    const refs = { 'factory/run-1-screens': taken }
    const pushes = []
    let body
    const api = async (method, path, data) => {
      if (path === '/rules/branches/main')
        return ['pull_request', 'non_fast_forward', 'deletion'].map((type) => ({ type, ruleset_id: 1 }))
      if (path === '/rulesets/1') return { enforcement: 'active', current_user_can_bypass: 'never' }
      if (path.startsWith('/git/ref/heads/')) {
        const sha = refs[path.slice('/git/ref/heads/'.length)]
        return sha ? { object: { sha } } : null
      }
      if (method === 'GET') return []
      body = data.body
      return { number: 3, html_url: 'u' }
    }
    const push = (_, sha, branch) => {
      if (fail && branch.endsWith('-screens')) throw new Error('refused')
      pushes.push(branch)
      refs[branch] = sha
    }
    await publishDraft({
      run: { ...run, screens },
      confirm: head,
      repoDirectory: '/repo',
      token: 't',
      api,
      push,
      authorize: async () => {},
      readConfig: config,
    })
    return { pushes, body }
  }
  const both = await attempt()
  assert.deepEqual(both.pushes, ['factory/run-1', 'factory/run-1-screens'])
  assert.match(both.body, new RegExp(`<details>[\\s\\S]*/${commit}/after/${name}\\.png`))
  assert.match((await attempt({ taken: commit })).body, /<details>/)
  for (const problem of [
    { fail: true },
    { taken: 'e'.repeat(40) },
    { config: (_, sha) => (sha === commit ? '{}' : quiet) },
  ]) {
    const { pushes, body } = await attempt(problem)
    assert.deepEqual(pushes, ['factory/run-1'])
    assert.match(body, /could not be uploaded/)
    assert.doesNotMatch(body, /<details>/)
  }
})
