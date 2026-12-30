import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { exactPaths } from './discovery.mjs'
import { git } from './git.mjs'
import { ScopeError } from './scope.mjs'

test('discovery pins exact ordinary and intended new files to the committed tree', (t) => {
  const source = mkdtempSync(join(tmpdir(), 'factory-discovery-'))
  t.after(() => rmSync(source, { recursive: true, force: true }))
  const at = (...args) => git(['-C', source, ...args])
  at('init', '--quiet')
  mkdirSync(join(source, 'docs/dir.md'), { recursive: true })
  writeFileSync(join(source, 'docs/dir.md/notes.md'), 'inside\n')
  writeFileSync(join(source, 'docs/guide.md'), 'guide\n')
  symlinkSync('guide.md', join(source, 'docs/link.md'))
  symlinkSync('dir.md', join(source, 'docs/linked-dir'))
  at('add', '.')
  at('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base')
  const tip = at('rev-parse', 'HEAD').trim()
  at('update-index', '--add', '--cacheinfo', '160000', tip, 'docs/module.md')
  at('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'add gitlink')
  const baseSha = at('rev-parse', 'HEAD').trim()
  mkdirSync(join(source, 'docs/untracked'))
  const validate = (paths) => exactPaths(paths, { source, baseSha })
  assert.deepEqual(validate(['docs/new.md', 'docs/guide.md']), ['docs/guide.md', 'docs/new.md'])
  for (const paths of [
    [],
    Array.from({ length: 11 }, (_, i) => `docs/${i}.md`),
    ['docs/guide.md', 'docs/guide.md'],
    ['docs/dir.md'],
    ['docs/'],
    ['docs/*.md'],
    ['docs/../README.md'],
    ['docs//guide.md'],
    ['/docs/guide.md'],
    ['docs/link.md'],
    ['docs/linked-dir/notes.md'],
    ['docs/module.md'],
    ['docs/module.md/notes.md'],
    ['docs/untracked/file.md'],
    ['docs/SECURITY.md'],
    ['supabase/migrations/next.ts'],
  ]) {
    assert.throws(() => validate(paths), ScopeError, String(paths))
  }
})
