import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { doctor } from './doctor.mjs'
import { github } from './github.mjs'

test('doctor runs only Pi --version and an authenticated read probe', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-doctor-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const entry = join(dir, 'fixture.mjs')
  writeFileSync(
    entry,
    `
    if (process.argv.at(-1) !== '--version' || process.env.FACTORY_GITHUB_TOKEN) process.exit(1);
    console.log('1.11.0');
  `,
  )
  const env = {
    FACTORY_PI_NODE: process.execPath,
    FACTORY_PI_ENTRY: entry,
    FACTORY_PI_PROFILE: join(dir, 'profile'),
    FACTORY_GITHUB_TOKEN: 'secret-fixture',
  }
  const probe = (code) => () =>
    github(env.FACTORY_GITHUB_TOKEN, {
      fetcher: async (_, options) => {
        assert.match(JSON.parse(options.body).query, /^query\(/)
        assert.equal(options.headers.authorization, 'Bearer secret-fixture')
        return Response.json({ data: { repository: { issues: { totalCount: 0 } } } }, { status: code })
      },
    }).probe()
  assert.equal((await doctor({ env, probeGitHub: probe(200) })).ready, true)
  const failure = await doctor({
    env: { ...env, FACTORY_PI_NODE: join(dir, 'missing') },
    probeGitHub: probe(403),
  })
  assert.equal(failure.ready, false)
  assert.equal(failure.failures.length, 2)
  assert.doesNotMatch(JSON.stringify(failure), /secret-fixture|missing/)
})
