import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { proposal } from './fixtures/planning.mjs'
import { checkout, git } from './git.mjs'
import { materialize, planIssue } from './planning.mjs'
import { toolset } from './tools.mjs'

const name = 'factory-issue-26'
const directory = `openspec/changes/${name}`
const spec = 'specs/wardrobe/spec.md'
const seed = 'schema: spec-driven\n'

const requirement = { name: 'Color swatches', text: 'Filters SHALL show color swatches.', scenarios: [] }

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'factory-plan-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const source = join(root, 'source')
  git(['init', '--quiet', source])
  writeFileSync(join(source, 'README.md'), 'Baseline\n')
  git(['-C', source, 'add', '.'])
  git(['-C', source, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base'])
  const baseSha = git(['-C', source, 'rev-parse', 'HEAD']).trim()
  const tree = checkout(source, baseSha, join(root, 'plan'))
  const calls = []
  const plan = ({
    status = 'planned',
    files = proposal,
    extra = {},
    invalid = false,
    operation = 'ADDED',
    capability = 'wardrobe',
  } = {}) =>
    planIssue({
      run: { baseSha },
      name,
      tree,
      tool: async (work, tool, [cmd, value, ...args]) => {
        calls.push([tool, cmd, value, ...args])
        let stdout = ''
        if (cmd === 'new') materialize(work, { [`${directory}/.openspec.yaml`]: seed })
        if (cmd === 'validate' && invalid) return { code: 1, stderr: 'Invalid spec.', stdout }
        if (cmd === 'show')
          stdout = JSON.stringify({ deltas: [{ spec: capability, operation, requirement }] })
        return { code: 0, stdout, stderr: '' }
      },
      invoke: async (assigned) => {
        assert.equal(assigned, directory)
        materialize(
          tree.work,
          Object.fromEntries(Object.entries(files).map(([file, body]) => [`${directory}/${file}`, body])),
        )
        materialize(tree.work, extra)
        return { status, reason: 'A product decision is needed.' }
      },
    })
  return { calls, plan }
}

test('planner freezes a strict, complete delta; no-op and escalation are distinct', async (t) => {
  const { calls, plan } = fixture(t)
  const result = await plan()
  assert.equal(result.name, name)
  assert.equal(result.files[`${directory}/${spec}`], proposal[spec])
  assert.deepEqual(
    calls.map((call) => call.slice(0, 2)),
    [
      ['openspec', 'new'],
      ['openspec', 'validate'],
      ['openspec', 'show'],
    ],
  )
  assert.ok(calls[1].includes('--strict'))
  assert.equal(await fixture(t).plan({ status: 'unchanged', files: {} }), null)
  await assert.rejects(fixture(t).plan({ status: 'escalate', files: {} }), /product decision/)
})

test('planner refuses writes outside its change, invalid and removed deltas, and sensitive contracts', async (t) => {
  await assert.rejects(fixture(t).plan({ extra: { 'openspec/specs/wardrobe/spec.md': 'unsafe' } }), /outside/)
  await assert.rejects(
    fixture(t).plan({ extra: { [`${directory}/.openspec.yaml`]: 'different' } }),
    /manifest/,
  )
  await assert.rejects(fixture(t).plan({ invalid: true }), /Strict OpenSpec validation failed/)
  await assert.rejects(fixture(t).plan({ operation: 'REMOVED' }), /need a maintainer/)
  await assert.rejects(fixture(t).plan({ capability: 'access' }), /sensitive contract/)
  await assert.rejects(fixture(t).plan({ files: { 'proposal.md': 'Missing files.' } }), /required/)
  await assert.rejects(fixture(t).plan({ status: 'unchanged' }), /wrote files/)
  await assert.rejects(fixture(t).plan({ files: { ...proposal, 'proposal.md': '\n'.repeat(301) } }), /cap/)
})

test('planner file tools read outside the write scope but cannot write there', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'factory-plan-tools-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  materialize(root, { 'README.md': 'baseline', [`${directory}/.openspec.yaml`]: seed })
  const tools = Object.fromEntries(
    toolset({
      FACTORY_WORKSPACE: root,
      FACTORY_TOOL_MODE: 'write',
      FACTORY_TOOL_BUDGET: '10',
      FACTORY_WRITE_SCOPE: directory,
    }).map((tool) => [tool.name, tool.call]),
  )
  assert.equal(tools.read_file({ path: 'README.md' }), 'baseline')
  assert.throws(() => tools.write_file({ path: 'README.md', content: 'bad' }), /outside the write scope/)
  assert.throws(
    () =>
      tools.replace_in_file({ path: `${directory}/../../../README.md`, old: 'baseline', replacement: 'bad' }),
    /outside the write scope/,
  )
  assert.match(tools.write_file({ path: `${directory}/proposal.md`, content: 'good' }), /Wrote/)
})
