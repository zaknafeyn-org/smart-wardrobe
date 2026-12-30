import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coordinatorTools, runChecks } from './checks.mjs'

test('coordinator runs pinned tooling in a separate sandbox, with no model or host credentials', async () => {
  const installed = []
  const calls = []
  const run = coordinatorTools('/trusted', {
    prepare: (path) => installed.push(path),
    exec: async (spec, command) => calls.push({ spec, command }),
  })
  await run('/proposal', 'openspec', ['validate', 'factory-issue-26', '--strict'])
  await run('/candidate', 'prettier', ['--write', '--', 'README.md'])
  assert.deepEqual(installed, ['/trusted'])
  assert.deepEqual(
    calls.map(({ command }) => command[0]),
    ['/tooling/node_modules/.bin/openspec', '/tooling/node_modules/.bin/prettier'],
  )
  assert.ok(
    calls.every(({ spec }) =>
      spec.readOnly.some(([path, mount]) => path === '/trusted' && mount === '/tooling'),
    ),
  )
  assert.ok(calls.every(({ spec }) => !JSON.stringify(spec.env).includes('TOKEN')))
  await assert.rejects(run('/candidate', 'sh', []), /Unknown coordinator tool/)
})

test('an install failure is reported as incomplete evidence, not skipped', async () => {
  const [result, ...rest] = await runChecks('/nonexistent', {
    prepare: () => {
      throw new Error('offline')
    },
  })
  assert.deepEqual([result.name, result.ok, rest.length], ['install', false, 0])
})
