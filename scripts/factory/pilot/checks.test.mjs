import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runChecks } from './checks.mjs'

test('an install failure is reported as incomplete evidence, not skipped', async () => {
  const [result, ...rest] = await runChecks('/nonexistent', {
    prepare: () => {
      throw new Error('offline')
    },
  })
  assert.deepEqual([result.name, result.ok, rest.length], ['install', false, 0])
})
