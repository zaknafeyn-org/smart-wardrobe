import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createConnection, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { startEgress } from './egress.mjs'
import { checkHost, runSandboxed } from './sandbox.mjs'
import { toolset } from './tools.mjs'

const factory = dirname(fileURLToPath(import.meta.url))
const node = dirname(dirname(process.execPath))

function directory(t) {
  const path = mkdtempSync(join(tmpdir(), 'factory-box-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}

test('tools stay inside the workspace, refuse links and respect role and budget', (t) => {
  const root = join(directory(t), 'work')
  mkdirSync(root)
  writeFileSync(join(root, '..', 'secret'), 'secret-fixture')
  symlinkSync('..', join(root, 'up'))
  const env = { FACTORY_WORKSPACE: root, FACTORY_TOOL_MODE: 'read', FACTORY_TOOL_BUDGET: '20' }
  assert.deepEqual(
    toolset(env).map((tool) => tool.name),
    ['list_files', 'read_file', 'search'],
  )
  const writer = Object.fromEntries(
    toolset({ ...env, FACTORY_TOOL_MODE: 'write' }).map((tool) => [tool.name, tool.call]),
  )
  for (const path of ['../secret', '/etc/passwd', 'up/secret', '.git/config', 'a/../../secret']) {
    assert.throws(() => writer.read_file({ path }), path)
    assert.throws(() => writer.write_file({ path, content: 'x' }), path)
  }
  writer.write_file({ path: 'docs/a.md', content: 'see https://untrusted.invalid/x' })
  assert.match(writer.search({ path: '.', query: 'untrusted' }), /docs\/a\.md:1/)
  const limited = toolset({ ...env, FACTORY_TOOL_BUDGET: '1' })[1]
  limited.call({ path: 'docs/a.md' })
  assert.throws(() => limited.call({ path: 'docs/a.md' }), /budget/)
})

test('the sandbox hides the host and has no network', async (t) => {
  checkHost()
  const dir = directory(t)
  writeFileSync(join(dir, 'publisher-token'), 'secret-fixture')
  mkdirSync(join(dir, 'work'))
  const server = createServer((socket) => socket.end('reached'))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const probe = `
    const fs = require('fs'), net = require('net')
    const seen = ${JSON.stringify([join(dir, 'publisher-token'), process.env.HOME, '/run/user', '/var/run/docker.sock'])}
      .filter((path) => fs.existsSync(path))
    const socket = net.connect(${server.address().port}, '127.0.0.1')
    const report = (network) => console.log(JSON.stringify({ seen, network, env: Object.keys(process.env).sort() }))
    socket.on('error', (error) => report(error.code))
    socket.on('connect', () => { report('connected'); socket.end() })`
  process.env.FACTORY_PUBLISH_TOKEN = 'secret-fixture'
  t.after(() => delete process.env.FACTORY_PUBLISH_TOKEN)
  const result = await runSandboxed(
    { readOnly: [[node, '/opt/node']], writable: [[join(dir, 'work'), '/work']], cwd: '/work' },
    ['/opt/node/bin/node', '-e', probe],
    { timeoutMs: 20_000 },
  )
  assert.equal(result.code, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), {
    seen: [],
    network: 'ECONNREFUSED',
    env: ['HOME', 'PATH', 'PWD'],
  })
})

test('a sandboxed process reaches only allowlisted hosts through the relay', async (t) => {
  const dir = directory(t)
  const dialled = []
  const echo = createServer((socket) => socket.on('data', () => socket.end('pong')))
  await new Promise((resolve) => echo.listen(0, '127.0.0.1', resolve))
  const close = await startEgress(join(dir, 'egress.sock'), ['api.allowed.test'], {
    dial: ({ host }, ready) => {
      dialled.push(host)
      return createConnection({ port: echo.address().port, host: '127.0.0.1' }, ready)
    },
  })
  t.after(async () => {
    await close()
    echo.close()
  })
  const probe = `
    const net = require('net')
    const ask = (target) => new Promise((resolve) => {
      const socket = net.connect(3128, '127.0.0.1', () => socket.write('CONNECT ' + target + ' HTTP/1.1\\r\\n\\r\\n'))
      let data = ''
      socket.on('data', (chunk) => {
        if (!data && String(chunk).includes('200')) socket.write('ping')
        data += chunk
      })
      socket.on('close', () => resolve(data.split('\\r\\n')[0] + (data.includes('pong') ? ' pong' : '')))
    })
    Promise.all(['api.allowed.test:443', 'untrusted.invalid:443', 'api.allowed.test:80'].map(ask))
      .then((answers) => console.log(JSON.stringify(answers)))`
  const result = await runSandboxed(
    {
      readOnly: [
        [node, '/opt/node'],
        [factory, '/opt/factory'],
      ],
      writable: [[join(dir, 'egress.sock'), '/egress.sock']],
    },
    ['/opt/node/bin/node', '/opt/factory/relay.mjs', '/egress.sock', '/opt/node/bin/node', '-e', probe],
    { timeoutMs: 20_000 },
  )
  assert.equal(result.code, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), [
    'HTTP/1.1 200 Connection Established pong',
    'HTTP/1.1 403 Forbidden',
    'HTTP/1.1 403 Forbidden',
  ])
  assert.deepEqual(dialled, ['api.allowed.test'])
})

test('a deadline kills the sandboxed process tree', async () => {
  const result = await runSandboxed({}, ['/usr/bin/sleep', '30'], { timeoutMs: 500 })
  assert.equal(result.stopped, 'timeout')
})
