import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { providerHosts, startEgress } from './egress.mjs'
import { parseResult, roleModel, roles } from './roles.mjs'
import { runSandboxed } from './sandbox.mjs'

const factory = dirname(fileURLToPath(import.meta.url))
const proxy = 'http://127.0.0.1:3128'
const authFailure =
  /\b401\b|authentication|unauthorized|invalid (x-)?api[- ]?key|no (api key|credentials)|not logged in|log ?in again|run \/login|oauth token/i

export class RunnerError extends Error {
  constructor(kind, message) {
    super(message)
    this.kind = kind
  }
}

function required(env, name) {
  if (!env[name] || !isAbsolute(env[name])) {
    throw new RunnerError('startup', `${name} must be an absolute path.`)
  }
  return env[name]
}

function toolEnvironment(role, planDirectory) {
  const { mode, toolBudget, maxTurns } = roles[role]
  return {
    FACTORY_WORKSPACE: '/work',
    FACTORY_TOOL_MODE: mode === 'plan' ? 'write' : mode,
    ...(mode === 'plan' ? { FACTORY_WRITE_SCOPE: planDirectory } : {}),
    FACTORY_TOOL_BUDGET: String(toolBudget),
    FACTORY_MAX_TURNS: String(maxTurns),
  }
}

/** The mounts shared by both CLIs: one workspace, the factory tools and the egress socket. */
function sandboxFor(
  role,
  { workspace, socket, env, planDirectory, readOnly = [], writable = [], variables = {} },
) {
  const mode = roles[role].mode
  if (mode === 'plan' && !/^openspec\/changes\/factory-issue-[1-9]\d{0,8}$/.test(planDirectory ?? '')) {
    throw new RunnerError('startup', 'The planner has no valid change directory.')
  }
  return {
    readOnly: [
      [dirname(dirname(required(env, 'FACTORY_PI_NODE'))), '/opt/node'],
      [factory, '/opt/factory'],
      ...(mode === 'write' ? [] : [[workspace, '/work']]),
      ...readOnly,
    ],
    writable: [
      [socket, '/egress.sock'],
      ...(mode === 'write' ? [[workspace, '/work']] : []),
      ...(mode === 'plan' ? [[join(workspace, planDirectory), `/work/${planDirectory}`]] : []),
      ...writable,
    ],
    env: {
      HTTP_PROXY: proxy,
      HTTPS_PROXY: proxy,
      ...toolEnvironment(role, planDirectory),
      ...variables,
    },
  }
}

const relay = ['/opt/node/bin/node', '/opt/factory/relay.mjs', '/egress.sock']

export function piCommand(role, provider, env, extensions = []) {
  const { model, thinking, provider: id } = roleModel(provider)
  return [
    ...relay,
    '/opt/node/bin/node',
    required(env, 'FACTORY_PI_ENTRY'),
    '--agent-dir',
    '/profile',
    '--mode',
    'json',
    '--print',
    '--no-session',
    '--provider',
    id,
    '--model',
    model,
    '--thinking',
    thinking,
    '--no-builtin-tools',
    '--no-extensions',
    '--no-mcp',
    '--no-skills',
    '--no-prompt-templates',
    '--no-themes',
    '--no-context-files',
    '--no-approve',
    '--extension',
    '/opt/factory/pi-tools.mjs',
    ...extensions.flatMap((path) => ['--extension', path]),
    '--system-prompt',
    roles[role].system,
  ]
}

/** Reads Pi's JSON event stream and returns the last assistant text. */
export function readPi({ code, stopped, stdout, stderr }) {
  if (stopped) throw new RunnerError(stopped === 'timeout' ? 'timeout' : 'output', `Pi stopped: ${stopped}.`)
  let started = false
  let last
  let tokens = 0
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue
    let event
    try {
      event = JSON.parse(line)
    } catch {
      throw new RunnerError('output', 'Pi produced a malformed event stream.')
    }
    if (event.type === 'session') started = true
    if (event.type === 'message_end' && event.message?.role === 'assistant') {
      last = event.message
      tokens += last.usage?.totalTokens ?? 0
    }
  }
  const failure = last?.stopReason === 'error' || last?.stopReason === 'aborted' || code !== 0
  if (failure) {
    const detail = `${last?.errorMessage ?? ''}\n${stderr}`
    if (authFailure.test(detail))
      throw new RunnerError('auth', 'Pi could not authenticate with the provider.')
    if (!started || !last) throw new RunnerError('startup', 'Pi did not start a model run.')
    throw new RunnerError('model', 'The model run failed.')
  }
  const text = (last?.content ?? [])
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('')
  if (!text) throw new RunnerError('output', 'Pi returned no final text.')
  return { text, tokens }
}

export function readClaude({ code, stopped, stdout, stderr }) {
  if (stopped) {
    throw new RunnerError(stopped === 'timeout' ? 'timeout' : 'output', `Claude Code stopped: ${stopped}.`)
  }
  let result
  try {
    result = JSON.parse(stdout)
  } catch {
    if (authFailure.test(stderr)) throw new RunnerError('auth', 'Claude Code could not authenticate.')
    throw new RunnerError(code ? 'startup' : 'output', 'Claude Code returned no result.')
  }
  if (code !== 0 || result.is_error || typeof result.result !== 'string') {
    if (authFailure.test(`${result.result}\n${stderr}`)) {
      throw new RunnerError('auth', 'Claude Code could not authenticate.')
    }
    throw new RunnerError('model', 'The Claude Code run failed.')
  }
  const usage = result.usage ?? {}
  return { text: result.result, tokens: (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0) }
}

async function withEgress(provider, runDirectory, work) {
  mkdirSync(runDirectory, { recursive: true, mode: 0o700 })
  const socket = join(runDirectory, 'egress.sock')
  const close = await startEgress(socket, providerHosts[provider])
  try {
    return await work(socket)
  } finally {
    await close()
  }
}

async function pi(request, { env, exec, extensions }) {
  const { role, provider, prompt, workspace, runDirectory, planDirectory } = request
  const entry = required(env, 'FACTORY_PI_ENTRY')
  const profile = required(env, 'FACTORY_PI_PROFILE')
  const release = entry.split('/node_modules/')[0]
  return withEgress(provider, runDirectory, async (socket) =>
    readPi(
      await exec(
        sandboxFor(role, {
          workspace,
          socket,
          env,
          readOnly: [[release, release]],
          writable: [[profile, '/profile']],
          planDirectory,
          variables: { PI_OFFLINE: '1' },
        }),
        piCommand(role, provider, env, extensions),
        { input: prompt, timeoutMs: roles[role].timeoutMs },
      ),
    ),
  )
}

async function claude(request, { env, exec }) {
  const { role, provider, prompt, workspace, runDirectory, planDirectory } = request
  const binary = required(env, 'FACTORY_CLAUDE_BIN')
  const profile = required(env, 'FACTORY_CLAUDE_PROFILE')
  return withEgress(provider, runDirectory, async (socket) => {
    const config = join(runDirectory, 'mcp.json')
    const server = {
      command: '/opt/node/bin/node',
      args: ['/opt/factory/mcp-tools.mjs'],
      env: toolEnvironment(role, planDirectory),
    }
    writeFileSync(config, JSON.stringify({ mcpServers: { factory: server } }))
    return readClaude(
      await exec(
        sandboxFor(role, {
          workspace,
          socket,
          env,
          readOnly: [
            [binary, '/opt/claude'],
            [config, '/mcp.json'],
          ],
          writable: [[profile, '/claude-profile']],
          planDirectory,
          variables: {
            CLAUDE_CONFIG_DIR: '/claude-profile',
            CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
            DISABLE_AUTOUPDATER: '1',
          },
        }),
        [
          ...relay,
          '/opt/claude',
          '--print',
          '--output-format',
          'json',
          '--model',
          roleModel(provider).model,
          '--tools',
          '',
          '--mcp-config',
          '/mcp.json',
          '--strict-mcp-config',
          '--allowedTools',
          'mcp__factory',
          '--setting-sources',
          '',
          '--no-session-persistence',
          '--system-prompt',
          roles[role].system,
        ],
        { input: prompt, timeoutMs: roles[role].timeoutMs },
      ),
    )
  })
}

/**
 * Runs one role. Pi is the default. Claude Code is tried once, only for an Anthropic role whose
 * Pi run failed to start or authenticate, after `restore` returns the workspace to its checkpoint.
 * The provider never changes and a model's answer is never retried.
 */
export async function runRole(request, { env, exec = runSandboxed, restore = () => {}, extensions = [] }) {
  const { role, provider } = request
  let cli = 'pi'
  let output
  try {
    output = await pi(request, { env, exec, extensions })
  } catch (error) {
    const eligible =
      error instanceof RunnerError &&
      ['auth', 'startup'].includes(error.kind) &&
      provider === 'anthropic' &&
      env.FACTORY_CLAUDE_BIN
    if (!eligible) throw error
    restore()
    cli = 'claude'
    output = await claude(request, { env, exec })
  }
  let result
  try {
    result = parseResult(role, output.text)
  } catch {
    throw new RunnerError('output', `The ${role} returned a malformed result.`)
  }
  const { model } = roleModel(provider)
  return { result, record: { role, provider, model, cli, tokens: output.tokens } }
}
