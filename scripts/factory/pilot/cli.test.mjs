import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { poll } from '../poll.mjs'
import { openState, submit } from '../state.mjs'
import { main } from './cli.mjs'
import { implemented, passed } from './fixtures/answers.mjs'
import { issueSource } from './fixtures/issue.mjs'
import { git } from './git.mjs'
import { planTool } from './fixtures/planning.mjs'
import { execute } from './orchestrate.mjs'

test('an operator takes an issue and a manual request to drafts; polling is untouched', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-cli-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const source = join(dir, 'source')
  git(['init', '--quiet', source])
  writeFileSync(join(source, 'README.md'), 'Wardobe\n')
  git(['-C', source, 'add', '.'])
  git(['-C', source, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'base'])
  const tokenFile = join(dir, 'token')
  writeFileSync(tokenFile, 'secret-fixture\n', { mode: 0o644 })
  const env = {
    FACTORY_STATE_DIR: join(dir, 'state'),
    FACTORY_GITHUB_TOKEN: 'fixture',
    FACTORY_MAINTAINERS: 'maintainer',
    FACTORY_PUBLISH_TOKEN_FILE: tokenFile,
  }
  let issue = {}
  const role = async (request) => {
    const answer = request.role === 'reviewer' ? passed : implemented({ 'README.md': 'Wardrobe\n' })
    for (const [path, content] of Object.entries(answer.files ?? {})) {
      writeFileSync(join(request.workspace, path), content)
    }
    return { result: answer.result, record: { role: request.role, cli: 'pi' } }
  }
  const published = []
  const deps = {
    source,
    host: () => {},
    base: () => git(['-C', source, 'rev-parse', 'HEAD']).trim(),
    run: (context) =>
      execute(context, { role, tool: planTool, checks: async () => [{ name: 'lint', ok: true }] }),
    fetcher: (...args) => issueSource(issue)(...args),
    api: (token) => {
      assert.equal(token, 'secret-fixture')
      return async (method, path) =>
        path.startsWith('/pulls/')
          ? { state: 'open', head: { sha: published.at(-1).head } }
          : { workflow_runs: [] }
    },
    publish: async ({ run, authorize }) => {
      await authorize()
      published.push(run)
      return { number: 9, head: run.head }
    },
  }
  const cli = (...args) => main(args, env, deps)

  const run = await cli('start', 'issue:1', '--path', 'README.md')
  assert.equal(run.status, 'ready')
  await assert.rejects(cli('start', 'issue:1', '--path', 'README.md'), /already has run/)
  await assert.rejects(cli('publish', run.id), /--confirm/)
  await assert.rejects(cli('publish', run.id, '--confirm', run.head), /mode 0600/)
  chmodSync(tokenFile, 0o600)
  issue = { labels: [] }
  await assert.rejects(cli('publish', run.id, '--confirm', run.head), /not authorized/)
  assert.equal(published.length, 0)
  issue = {}
  assert.equal((await cli('publish', run.id, '--confirm', run.head)).status, 'published')
  assert.equal((await cli('verify', run.id)).status, 'incomplete')
  await assert.rejects(cli('cancel', run.id), /published/)

  const db = openState(env.FACTORY_STATE_DIR)
  const local = submit(db, 'direct', 'Fix a typo')
  assert.equal((await poll(db, 'o/r', { list: async () => new Map() })).outcome, 'ok')
  db.close()
  const manual = await cli('start', local.id, '--path', 'README.md', '--implementer', 'anthropic')
  assert.deepEqual([manual.status, manual.review.provider], ['ready', 'openai'])
  assert.equal((await cli('status')).length, 2)
  assert.ok(!JSON.stringify(await cli('status', manual.id)).includes('secret-fixture'))
  await assert.rejects(cli('start'), /Usage/)

  // Recovery: an unreachable source stays recoverable, withdrawn approval does not.
  const failing = {
    ...deps,
    run: (context) => execute(context, { role: async () => Promise.reject(new Error('boom')) }),
  }
  issue = { body: 'The caption is wrong.' }
  const broken = await main(['start', 'issue:1', '--path', 'README.md'], env, failing)
  assert.equal(broken.status, 'failed')
  const offline = async () => Promise.reject(new Error('offline'))
  await assert.rejects(main(['recover', broken.id], env, { ...deps, fetcher: offline }), /connection failed/)
  assert.equal((await cli('status', broken.id)).status, 'failed')
  issue = { labels: [] }
  await assert.rejects(cli('recover', broken.id), /not authorized/)
  assert.equal((await cli('status', broken.id)).status, 'needs-maintainer')
  await assert.rejects(cli('merge', run.id), /Usage/)
})
