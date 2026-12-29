import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

test('the MCP server lists only the role tools and reports refusals as errors', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'factory-mcp-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const request = (id, method, params) => JSON.stringify({ jsonrpc: '2.0', id, method, params })
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('./mcp-tools.mjs', import.meta.url))], {
    encoding: 'utf8',
    env: { FACTORY_WORKSPACE: root, FACTORY_TOOL_MODE: 'read', FACTORY_TOOL_BUDGET: '5' },
    input: [
      request(1, 'initialize', {}),
      request(2, 'tools/list'),
      request(3, 'tools/call', { name: 'read_file', arguments: { path: '../x' } }),
      request(4, 'tools/call', { name: 'write_file', arguments: { path: 'x', content: '' } }),
      '',
    ].join('\n'),
  })
  const [, list, outside, write] = child.stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).result)
  assert.deepEqual(
    list.tools.map((tool) => tool.name),
    ['list_files', 'read_file', 'search'],
  )
  assert.ok(outside.isError && write.isError)
})
