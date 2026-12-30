// Host integration: real Pi CLI, real extension and real sandbox with a scripted provider.
// Skipped unless FACTORY_PI_NODE and FACTORY_PI_ENTRY are set.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { roles } from './roles.mjs'
import { runRole } from './runner.mjs'

const skip = !process.env.FACTORY_PI_NODE || !process.env.FACTORY_PI_ENTRY

test('Pi in the sandbox reaches only the confined file tools', { skip }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-pi-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const workspace = join(dir, 'work')
  const profile = join(dir, 'profile')
  mkdirSync(workspace)
  mkdirSync(profile)
  writeFileSync(join(profile, 'auth.json'), '{}')
  writeFileSync(join(workspace, 'README.md'), 'hello\n')
  symlinkSync('/profile', join(workspace, 'escape'))
  const env = { ...process.env, FACTORY_PI_PROFILE: profile }
  delete env.FACTORY_CLAUDE_BIN
  const scoped = await runRole(
    { role: 'discovery', provider: 'openai', prompt: 'go', workspace, runDirectory: join(dir, 'discovery') },
    { env, extensions: ['/opt/factory/fixtures/provider.mjs'] },
  )
  assert.deepEqual(scoped.result, { status: 'scoped', paths: ['README.md'] })
  assert.ok(!existsSync(join(workspace, 'docs/note.md')))

  const planDirectory = 'openspec/changes/factory-issue-26'
  mkdirSync(join(workspace, planDirectory), { recursive: true })
  const planned = await runRole(
    {
      role: 'planner',
      provider: 'openai',
      prompt: 'go',
      workspace,
      planDirectory,
      runDirectory: join(dir, 'plan'),
    },
    { env, extensions: ['/opt/factory/fixtures/provider.mjs'] },
  )
  assert.equal(planned.result.status, 'planned')
  assert.ok(existsSync(join(workspace, planDirectory, 'proposal.md')))
  assert.ok(!existsSync(join(workspace, 'docs/note.md')))

  const { result, record } = await runRole(
    { role: 'implementer', provider: 'openai', prompt: 'go', workspace, runDirectory: join(dir, 'run') },
    { env, extensions: ['/opt/factory/fixtures/provider.mjs'] },
  )
  const [list, absolute, link, write, shell] = JSON.parse(result.summary)
  assert.equal(record.cli, 'pi')
  assert.match(list.text, /README\.md/)
  assert.ok(absolute.error && /outside the workspace/.test(absolute.text), absolute.text)
  assert.ok(link.error && /Symbolic links/.test(link.text), link.text)
  assert.ok(!write.error)
  assert.ok(shell.error, 'there must be no shell tool')
  assert.ok(existsSync(join(workspace, 'docs/note.md')))
  assert.equal(readFileSync(join(workspace, 'docs/note.md'), 'utf8'), 'written by the fixture\n')
})

test('the turn cap aborts a Pi run that keeps calling tools', { skip }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'factory-turns-'))
  const limit = roles.implementer.maxTurns
  roles.implementer.maxTurns = 2
  t.after(() => {
    roles.implementer.maxTurns = limit
    rmSync(dir, { recursive: true, force: true })
  })
  mkdirSync(join(dir, 'work'))
  mkdirSync(join(dir, 'profile'))
  const env = { ...process.env, FACTORY_PI_PROFILE: join(dir, 'profile') }
  delete env.FACTORY_CLAUDE_BIN
  await assert.rejects(
    runRole(
      {
        role: 'implementer',
        provider: 'openai',
        prompt: 'go',
        workspace: join(dir, 'work'),
        runDirectory: join(dir, 'run'),
      },
      { env, extensions: ['/opt/factory/fixtures/provider.mjs'] },
    ),
    { name: 'Error' },
  )
  assert.ok(!existsSync(join(dir, 'work/docs/note.md')), 'the fourth turn must not run')
})
