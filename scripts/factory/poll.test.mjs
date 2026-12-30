import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { github, repository } from './github.mjs'
import { poll } from './poll.mjs'
import { openState, status } from './state.mjs'

const labels = (...names) => ({ nodes: names.map((name) => ({ name })), pageInfo: { hasNextPage: false } })
const open = (number) => ({ number, state: 'OPEN', createdAt: '2025-01-01T00:00:00Z', labels: labels() })
const page = (nodes, endCursor = null) => ({
  issues: { nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } },
})
function fixture(...pages) {
  return github('fixture-only', {
    maintainers: ['maintainer'],
    fetcher: async (url, options) => {
      assert.equal(url, 'https://api.github.com/graphql')
      assert.equal(options.redirect, 'error')
      const request = JSON.parse(options.body)
      assert.match(request.query, /^query\(/)
      assert.doesNotMatch(request.query, /pullRequests|mutation/)
      assert.ok(pages.length, 'unexpected request')
      const result = pages.shift()
      if (result instanceof Error) throw result
      return Response.json({ data: { repository: result } })
    },
  })
}

test('paginated issue-only reads, restart deduplication and confirmed closure', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-poll-'))
  let db = openState(dir)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await poll(db, repository, fixture(page([open(1)], 'second'), page([open(2)])), () => 1)
  db.close()
  db = openState(dir)
  await poll(db, repository, fixture(page([open(1), open(2)])), () => 2)
  assert.deepEqual(
    status(db, repository, 3).issues.map(({ number }) => number),
    [1, 2],
  )
  await assert.rejects(poll(db, repository, fixture(page([], 'second'), new Error('partial')), () => 3))
  assert.equal(status(db, repository, 4).stale, true)
  assert.equal(status(db, repository, 4).poll.outcome, 'failed')
  assert.equal(status(db, repository, 4).issues[1].disposition, 'discovered')
  await poll(db, repository, fixture(page([open(1)]), { issue: { number: 2, state: 'CLOSED' } }), () => 5)
  assert.equal(status(db, repository, 6).issues[1].disposition, 'closed')
  assert.equal(status(db, repository, 600_005).stale, true)
})

test('a concurrent poll cannot start while the first poll holds a lease', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-lease-'))
  const first = openState(dir)
  const second = openState(dir)
  t.after(() => {
    first.close()
    second.close()
    rmSync(dir, { recursive: true, force: true })
  })
  let finish
  const pending = poll(
    first,
    repository,
    {
      list: () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    },
    () => 1,
  )
  assert.deepEqual(await poll(second, repository, fixture(), () => 2), { outcome: 'running' })
  finish(new Map())
  assert.equal((await pending).outcome, 'ok')
})

test('current scope requires a trusted label event after edits', async () => {
  const ready = 'factory:ready'
  const issue = { ...open(1), labels: labels(ready) }
  const add = (login, day = '02') => ({
    __typename: 'LabeledEvent',
    actor: { login },
    label: { name: ready },
    createdAt: `2025-01-${day}T00:00:00Z`,
  })
  const history = (metadata, nodes, startCursor = null) => ({
    issue: {
      ...metadata,
      timelineItems: { nodes, pageInfo: { hasPreviousPage: !!startCursor, startCursor } },
    },
  })
  const reviewed = add('maintainer')
  const edited = { ...issue, lastEditedAt: '2025-01-03T00:00:00Z' }
  const removed = { __typename: 'UnlabeledEvent', label: { name: ready } }
  for (const [pages, expected] of [
    [[history(issue, [reviewed])], 'ready'],
    [[history(issue, [add('reporter')])], 'approval-required'],
    [[history(issue, [])], 'approval-required'],
    [[history(edited, [reviewed])], 'approval-required'],
    [[history(issue, [reviewed, { __typename: 'RenamedTitleEvent' }])], 'approval-required'],
    [[history(issue, [reviewed, removed])], 'approval-required'],
    [[history(edited, [reviewed, removed, add('maintainer', '04')])], 'ready'],
    [[history(issue, [], 'older'), history(issue, [reviewed])], 'ready'],
  ])
    assert.equal((await fixture(...pages).reconcile(issue)).disposition, expected)
  assert.equal((await fixture().reconcile(open(1))).disposition, 'discovered')
  assert.equal((await fixture({ issue: open(1) }).reconcile(issue)).disposition, 'discovered')
  assert.equal(
    (await fixture({ issue: { number: 1, state: 'CLOSED' } }).reconcile(issue)).disposition,
    'closed',
  )
  await assert.rejects(fixture({ issue }).reconcile(issue), /Incomplete readiness event history/)
})

test('eligible issue text never becomes a shell command, URL, query, or status output', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-boundary-'))
  const db = openState(dir)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const marker = join(dir, 'ran-command')
  const ready = 'factory:ready'
  const issue = {
    ...open(1),
    labels: labels(ready),
    title: `touch "${marker}"`,
    body: 'https://untrusted.invalid/attachment',
  }
  const event = {
    __typename: 'LabeledEvent',
    actor: { login: 'maintainer' },
    label: { name: ready },
    createdAt: '2025-01-02T00:00:00Z',
  }
  const detail = {
    issue: { ...issue, timelineItems: { nodes: [event], pageInfo: { hasPreviousPage: false } } },
  }
  await poll(db, repository, fixture(page([issue]), detail))
  assert.equal(existsSync(marker), false)
  const result = status(db, repository)
  assert.deepEqual(result.issues, [{ number: 1, disposition: 'ready', eligible: true }])
  assert.doesNotMatch(JSON.stringify(result), /untrusted|ran-command/)
})

test('comment reads page through, mark maintainer authorship and refuse incomplete data', async () => {
  const comment = (id, login, extra = {}) => ({
    id,
    author: login && { login },
    authorAssociation: 'NONE',
    body: 'x',
    createdAt: '2026-01-01T00:00:00Z',
    lastEditedAt: null,
    editor: null,
    ...extra,
  })
  const edited = (login) => ({ lastEditedAt: '2026-01-02T00:00:00Z', editor: login && { login } })
  const pages = [
    [comment('a', 'Boss'), comment('b', 'other'), comment('c', null)],
    [
      comment('d', 'boss', edited('boss')),
      comment('e', 'boss', edited('other')),
      comment('f', 'boss', edited()),
    ],
  ]
  const read = (last) =>
    github('t', {
      maintainers: ['boss'],
      fetcher: async (_, options) => {
        const page = JSON.parse(options.body).variables.cursor ? 1 : 0
        const pageInfo = { hasNextPage: page === 0 || last !== undefined, endCursor: page ? last : 'next' }
        return Response.json({
          data: { repository: { issue: { number: 1, comments: { nodes: pages[page], pageInfo } } } },
        })
      },
    }).comments(1)
  assert.deepEqual(
    (await read()).map(({ id, trusted }) => [id, trusted]),
    [
      ['a', true],
      ['b', false],
      ['c', false],
      ['d', true],
      ['e', false],
      ['f', false],
    ],
  )
  await assert.rejects(read('next'), /Incomplete issue comments/)
})
