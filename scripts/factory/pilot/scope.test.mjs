import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openState, submit } from '../state.mjs'
import { issueSource } from './fixtures/issue.mjs'
import { changes, checkout, commit, git } from './git.mjs'
import { classifyDiff, classifyPlan } from './policy.mjs'
import { assertCurrent, bindScope, bindSnapshot } from './scope.mjs'

const env = { FACTORY_GITHUB_TOKEN: 'fixture', FACTORY_MAINTAINERS: 'maintainer' }
const paths = ['apps/web/src/grid']
const bind = (issue, extra = {}) =>
  bindScope('issue:1', extra.paths ?? paths, { env, baseSha: 'base', fetcher: issueSource(issue) })

test('binds an authorized issue and blocks revocation, closure and edits', async () => {
  const bound = await bind({})
  const current = (issue) => assertCurrent(bound, { env, fetcher: issueSource(issue) })
  await current({})
  await assert.rejects(current({ labels: [] }), /not authorized/)
  await assert.rejects(current({ state: 'CLOSED' }), /not authorized/)
  await assert.rejects(current({ editedAt: '2025-01-03T00:00:00Z' }), /not authorized/)
  await assert.rejects(current({ body: 'Now something else' }), /scope changed/)
  await assert.rejects(bind({ labels: [] }), /not authorized/)
})

test('refuses sensitive or unclassifiable plans', async () => {
  await assert.rejects(bind({ body: 'Relax the RLS policy' }), /sensitive topic/)
  await assert.rejects(bind({ body: 'Upgrade a dependency' }), /sensitive topic/)
  for (const path of [
    'supabase/migrations',
    '.github/workflows/ci.yml',
    'scripts/factory',
    'package.json',
    'apps/web/vite.config.ts',
    'apps/web/src/auth',
    'docs/adr/0001.md',
    'apps/web/src/../../../x.ts',
  ]) {
    assert.notDeepEqual(classifyPlan('Fix a typo', [path]), [], path)
  }
  assert.deepEqual(classifyPlan('Fix a typo', ['docs/TESTING.md', 'packages/domain/src']), [])
  assert.notDeepEqual(classifyPlan('Fix a typo', []), [])
})

test('only scheduled discovery can defer paths; issue content still passes text policy', async () => {
  const scope = { text: 'Fix a typo\n\n### Compatibility and migration impact\n\nNone.', revision: 'one' }
  const pending = bindSnapshot('issue:1', null, scope, 'base')
  assert.equal(pending.paths, null)
  assert.equal(pending.text, scope.text)
  assert.throws(
    () => bindSnapshot('issue:1', null, { ...scope, text: `${scope.text}\nAdd a migration.` }, 'base'),
    /sensitive topic/,
  )
  assert.throws(
    () => bindSnapshot('issue:1', null, { ...scope, text: 'Permission fixes' }, 'base'),
    /sensitive/,
  )
  assert.throws(
    () =>
      bindSnapshot(
        'issue:1',
        null,
        { ...scope, text: 'Fix a typo\n\n### Permissions or cost impact\n\nNone.' },
        'base',
      ),
    /infrastructure forms/,
  )
  await assert.rejects(bind({}, { paths: [] }), /no paths were declared/)
})

test('local submissions must exist, and OpenSpec changes must be active at the base', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-scope-'))
  const db = openState(join(dir, 'state'))
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const source = join(dir, 'source')
  git(['init', '--quiet', source])
  git([
    '-C',
    source,
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@t',
    'commit',
    '--quiet',
    '--allow-empty',
    '-m',
    'base',
  ])
  const baseSha = git(['-C', source, 'rev-parse', 'HEAD']).trim()
  const context = { db, env, source, baseSha }
  const direct = submit(db, 'direct', 'Fix a typo')
  assert.equal((await bindScope(direct.id, paths, context)).text, 'Fix a typo')
  await assert.rejects(bindScope('local:missing', paths, context), /Unknown local submission/)
  const change = submit(db, 'openspec', 'not-there')
  await assert.rejects(bindScope(change.id, paths, context), /not active at the base/)
})

test('the actual diff is judged, including symlinks, deletions and undeclared files', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-diff-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const source = join(dir, 'source')
  git(['init', '--quiet', source])
  writeFileSync(join(source, 'README.md'), 'one\n')
  git(['-C', source, 'add', 'README.md'])
  git(['-C', source, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'base'])
  const base = git(['-C', source, 'rev-parse', 'HEAD']).trim()
  const tree = checkout(source, base, join(dir, 'run'))
  writeFileSync(join(tree.work, 'README.md'), 'two\n')
  let head = commit(tree, 'docs: fix')
  assert.deepEqual(classifyDiff(changes(tree.at, base, head), ['README.md']), [])
  assert.match(classifyDiff(changes(tree.at, base, head), ['docs']).join(), /outside the declared/)
  symlinkSync('/etc/passwd', join(tree.work, 'link.md'))
  writeFileSync(join(tree.work, 'package.json'), '{}')
  rmSync(join(tree.work, 'README.md'))
  head = commit(tree, 'bad')
  const reasons = classifyDiff(changes(tree.at, base, head), ['README.md']).join()
  assert.match(reasons, /symlinks/)
  assert.match(reasons, /dependency/)
  assert.match(reasons, /deletions/)
})
