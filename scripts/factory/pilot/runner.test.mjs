import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { runRole } from './runner.mjs'

const env = {
  FACTORY_PI_NODE: '/x/node/bin/node',
  FACTORY_PI_ENTRY: '/x/release/node_modules/pi/cli.js',
  FACTORY_PI_PROFILE: '/x/profile',
  FACTORY_CLAUDE_BIN: '/x/claude',
  FACTORY_CLAUDE_PROFILE: '/x/claude-profile',
}
const done = JSON.stringify({ status: 'done', summary: 'ok', behaviorChange: false })
const events = (message) =>
  [{ type: 'session' }, { type: 'message_end', message: { role: 'assistant', ...message } }]
    .map((event) => JSON.stringify(event))
    .join('\n')
const answered = (text) => ({ code: 0, stdout: events({ content: [{ type: 'text', text }] }), stderr: '' })
const unauthenticated = {
  code: 1,
  stdout: events({ stopReason: 'error', errorMessage: '401 authentication_error', content: [] }),
  stderr: '',
}
const claudeAnswered = { code: 0, stdout: JSON.stringify({ result: done }), stderr: '' }

function harness(t, ...outputs) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-runner-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const calls = []
  let restored = 0
  const run = (provider, role = 'implementer') =>
    runRole(
      { role, provider, prompt: 'task', workspace: dir, runDirectory: dir },
      {
        env,
        restore: () => restored++,
        exec: async (spec, command, options) => {
          calls.push({ spec, command, options })
          return outputs.shift()
        },
      },
    )
  return { calls, run, restored: () => restored }
}

test('pins provider, model, tools and mounts for a Pi run', async (t) => {
  const { calls, run } = harness(t, answered(`\`\`\`json\n${done}\n\`\`\``))
  const { record } = await run('openai')
  assert.deepEqual([record.cli, record.provider, record.model], ['pi', 'openai', 'gpt-6.2-sol'])
  const [{ command, spec, options }] = calls
  const line = command.join(' ')
  assert.match(line, /--provider openai-codex --model gpt-6\.2-sol --thinking low/)
  assert.match(line, /--no-builtin-tools --no-extensions --no-mcp/)
  assert.equal(options.input, 'task')
  assert.ok(options.timeoutMs > 0)
  assert.equal(spec.env.FACTORY_TOOL_MODE, 'write')
  assert.ok(!JSON.stringify(spec).includes('TOKEN'))
})

test('discovery has a bounded, read-only workspace and a strict result contract', async (t) => {
  const result = { status: 'scoped', paths: ['README.md'] }
  const { calls, run } = harness(t, answered(JSON.stringify(result)))
  assert.deepEqual((await run('openai', 'discovery')).result, result)
  const [{ spec, options }] = calls
  assert.equal(spec.env.FACTORY_TOOL_MODE, 'read')
  assert.ok(spec.readOnly.some(([, target]) => target === '/work'))
  assert.ok(!spec.writable.some(([, target]) => target === '/work'))
  assert.ok(options.timeoutMs < 900_000)
  await assert.rejects(harness(t, answered(done)).run('openai', 'discovery'), { kind: 'output' })
})

test('falls back to Claude Code once, only for Anthropic start or auth failures', async (t) => {
  const anthropic = harness(t, unauthenticated, claudeAnswered)
  const { record } = await anthropic.run('anthropic')
  assert.equal(record.cli, 'claude')
  assert.equal(anthropic.restored(), 1)
  const fallback = anthropic.calls[1].command.join(' ')
  assert.match(fallback, /--tools {2}--mcp-config \/mcp\.json --strict-mcp-config/)

  const openai = harness(t, unauthenticated, claudeAnswered)
  await assert.rejects(openai.run('openai'), { kind: 'auth' })
  assert.equal(openai.calls.length, 1)

  const startup = harness(t, { code: 127, stdout: '', stderr: 'not found' }, claudeAnswered)
  assert.equal((await startup.run('anthropic')).record.cli, 'claude')

  const both = harness(t, unauthenticated, { code: 1, stdout: '', stderr: 'Not logged in' })
  await assert.rejects(both.run('anthropic'), { kind: 'auth' })
  assert.equal(both.calls.length, 2)
})

test('timeouts, model errors and malformed results are not retried', async (t) => {
  const rateLimited = {
    code: 1,
    stdout: events({ stopReason: 'error', errorMessage: '529 overloaded', content: [] }),
    stderr: '',
  }
  for (const [output, kind] of [
    [{ code: 1, stopped: 'timeout', stdout: '', stderr: '' }, 'timeout'],
    [{ code: 1, stopped: 'output-limit', stdout: '', stderr: '' }, 'output'],
    [{ code: 0, stdout: 'not json', stderr: '' }, 'output'],
    [rateLimited, 'model'],
    [answered('I refuse'), 'output'],
    [answered('{"status":"done"}'), 'output'],
    [answered('{"status":"approved"}'), 'output'],
  ]) {
    const { calls, run } = harness(t, output, claudeAnswered)
    await assert.rejects(run('anthropic'), { kind })
    assert.equal(calls.length, 1)
  }
})
