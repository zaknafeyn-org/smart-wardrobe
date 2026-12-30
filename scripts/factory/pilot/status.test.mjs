import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { githubApi } from './broker.mjs'
import { tracker } from './fixtures/tracker.mjs'
import { createReporter, marker, outcome, skipped, statusLabels, statusWarnings } from './status.mjs'

function setup(t, options) {
  const directory = mkdtempSync(join(tmpdir(), 'factory-status-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const github = tracker(options)
  return { github, reporter: createReporter({ api: github.request, directory }) }
}

test('the broker can only manage its own status labels and comment', async () => {
  const reached = []
  const api = githubApi('t', async (url, options) => {
    reached.push(`${options.method} ${url.split('smart-wardrobe')[1]}`)
    return Response.json([])
  })
  const own = `${marker}\nx`
  for (const [method, path, body] of [
    ['POST', '/issues/1/labels', { labels: ['factory:ready'] }],
    ['POST', '/issues/1/labels', { labels: ['factory:skipped', 'factory:ready'] }],
    ['POST', '/issues/1/labels', { labels: ['bug'] }],
    ['PUT', '/issues/1/labels', { labels: [] }],
    ['DELETE', '/issues/1/labels/factory%3Aready'],
    ['DELETE', '/issues/1/labels/bug'],
    ['DELETE', '/issues/1/labels'],
    ['PATCH', '/issues/1', { state: 'closed' }],
    ['PATCH', '/issues/1', { body: own }],
    ['POST', '/issues', { title: 'x' }],
    ['POST', '/labels', { name: 'x' }],
    ['POST', '/issues/1/comments', { body: 'anything else' }],
    ['PATCH', '/issues/comments/5', { body: 'anything else' }],
    ['POST', '/issues/1/comments', { body: '<!-- factory-question:r1:3 -->\nx' }],
    ['POST', '/issues/1/comments', { body: 'x\n<!-- factory-question:r1:1 -->\n' }],
    ['PATCH', '/issues/comments/5', { body: '<!-- factory-question:r1:1 -->\nx' }],
    ['DELETE', '/issues/comments/5'],
  ]) {
    await assert.rejects(api(method, path, body), /does not allow/, `${method} ${path}`)
  }
  assert.deepEqual(reached, [])
  await api('POST', '/issues/1/labels', { labels: ['factory:skipped'] })
  await api('DELETE', '/issues/1/labels/factory%3Askipped')
  await api('POST', '/issues/1/comments', { body: own })
  await api('POST', '/issues/1/comments', { body: '<!-- factory-question:r1:1 -->\nx' })
  assert.equal(reached.length, 4)
})

test('one comment and one label follow the run; unchanged states are not rewritten', async (t) => {
  const { github, reporter } = setup(t)
  github.of(7).labels.add('factory:ready').add('bug')
  await skipped(reporter, 7, 'The "Files" section is empty. @someone <b>`x`</b>')
  const writes = github.writes.length
  await skipped(reporter, 7, 'The "Files" section is empty. @someone <b>`x`</b>')
  assert.equal(github.writes.length, writes)
  assert.deepEqual(github.view(7).labels, ['factory:ready', 'bug', 'factory:skipped'])
  assert.match(github.view(7).comments[0], /Not picked up: `The "Files" section is empty. @someone b x \/b `/)

  const run = { id: 'r1', selection: 'issue:7', status: 'active' }
  await outcome(reporter, run)
  await outcome(reporter, { ...run, status: 'published', pull: { number: 9, url: 'https://x/9' } })
  assert.deepEqual(github.view(7).labels, ['factory:ready', 'bug', 'factory:draft-ready'])
  assert.equal(github.view(7).comments.length, 1)
  assert.match(github.view(7).comments[0], /https:\/\/x\/9/)
})

test('never posts run reasons, paths or model output', async (t) => {
  const { github, reporter } = setup(t)
  for (const [status, reason, expected] of [
    ['failed', 'auth: token sk-secret at /home/me', /model login failed/],
    ['failed', 'ENOENT /home/me/secret', /see the run details/],
    ['blocked', 'Review blocked: SECRET finding', /review or the checks/],
    ['needs-maintainer', 'SECRET question from the model', /needs a decision/],
    [
      'needs-maintainer',
      'Behavior changes without an accepted OpenSpec change.',
      /no accepted specification/,
    ],
  ]) {
    await outcome(reporter, { id: 'r', selection: 'issue:2', status, reason })
    assert.match(github.view(2).comments[0], expected)
    assert.doesNotMatch(github.view(2).comments[0], /SECRET|sk-secret|\/home/)
  }
  await outcome(reporter, { id: 'r', selection: 'local:x', status: 'failed' })
  assert.equal(github.view(2).comments.length, 1)
})

test('ignores a stranger copying the marker, and reports failures without throwing', async (t) => {
  const { github, reporter } = setup(t, { existing: [] })
  github.of(3).comments.push({ id: 99, body: `${marker}\nfake`, author_association: 'NONE' })
  await skipped(reporter, 3, 'empty')
  assert.equal(github.view(3).comments.length, 2)
  assert.equal(github.view(3).comments[0], `${marker}\nfake`)
  assert.deepEqual(github.view(3).labels, [])
  assert.match(reporter.errors[0].error, /does not exist/)

  const broken = createReporter({
    api: async () => {
      throw new Error('GitHub POST failed (HTTP 403).')
    },
    directory: tmpdir(),
  })
  await skipped(broken, 3, 'empty')
  assert.match(broken.errors[0].error, /403/)
})

test('preflight warns about missing labels and permission without changing anything', async () => {
  const github = tracker()
  github.of(4).labels.add(statusLabels[0])
  assert.deepEqual(await statusWarnings(github.request, 4), [])
  assert.deepEqual(github.view(4).labels, [statusLabels[0]])
  assert.match((await statusWarnings(tracker({ existing: [] }).request, null))[0], /does not exist/)
  const denied = async (method, path) => {
    if (method === 'DELETE') throw new Error('GitHub DELETE failed (HTTP 403).')
    return path.startsWith('/labels/') ? {} : []
  }
  assert.match((await statusWarnings(denied, 4)).join(), /cannot be written.*403/)
})
