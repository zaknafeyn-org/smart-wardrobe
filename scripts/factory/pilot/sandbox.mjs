import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

const base = [
  '--die-with-parent',
  '--new-session',
  '--unshare-all',
  '--clearenv',
  '--ro-bind',
  '/usr',
  '/usr',
  '--symlink',
  'usr/bin',
  '/bin',
  '--symlink',
  'usr/sbin',
  '/sbin',
  '--symlink',
  'usr/lib',
  '/lib',
  '--symlink',
  'usr/lib64',
  '/lib64',
  '--proc',
  '/proc',
  '--dev',
  '/dev',
  '--tmpfs',
  '/tmp',
]

/**
 * bwrap arguments. The sandbox never has a network interface other than loopback,
 * and sees only what is listed: no home directory, sockets or environment from the host.
 */
export function sandboxArgs({ readOnly = [], writable = [], env = {}, cwd = '/tmp' }) {
  const args = [...base]
  if (existsSync('/etc/ssl')) args.push('--ro-bind', '/etc/ssl', '/etc/ssl')
  for (const [from, to] of readOnly) args.push('--ro-bind', from, to)
  for (const [from, to] of writable) args.push('--bind', from, to)
  const variables = { PATH: '/opt/node/bin:/usr/bin:/bin', HOME: '/tmp', ...env }
  for (const [name, value] of Object.entries(variables)) args.push('--setenv', name, value)
  args.push('--chdir', cwd, '--')
  return args
}

const scope = ['--user', '--scope', '--quiet', '--collect', '-p', 'MemoryMax=6G', '-p', 'TasksMax=1024']

/** Runs a sandboxed command with a deadline, output cap and cgroup resource limits. */
export function runSandboxed(spec, command, { input = '', timeoutMs, maxBytes = 4 * 1024 * 1024 } = {}) {
  return new Promise((resolve) => {
    const child = spawn('systemd-run', [...scope, '--', 'bwrap', ...sandboxArgs(spec), ...command], {
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      // Only what systemd-run needs to reach the user manager; bwrap clears it for the payload.
      env: { PATH: '/usr/bin:/bin', XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR ?? '' },
    })
    const output = { stdout: [], stderr: [] }
    let size = 0
    let stopped = null
    const stop = (reason) => {
      stopped ??= reason
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        // already gone
      }
    }
    const timer = setTimeout(() => stop('timeout'), timeoutMs)
    for (const name of ['stdout', 'stderr']) {
      child[name].on('data', (chunk) => {
        size += chunk.length
        if (size > maxBytes) stop('output-limit')
        else output[name].push(chunk)
      })
    }
    child.stdin.on('error', () => {})
    child.stdin.end(input)
    const done = (code) => {
      clearTimeout(timer)
      resolve({
        code,
        stopped,
        stdout: Buffer.concat(output.stdout).toString(),
        stderr: Buffer.concat(output.stderr).toString(),
      })
    }
    child.on('error', () => done(127))
    child.on('close', (code) => done(code ?? 1))
  })
}

/** Fails closed when the host cannot enforce the boundaries. */
export function checkHost(spawner = spawnSync) {
  const result = spawner('systemd-run', [...scope, '--', 'bwrap', ...sandboxArgs({}), '/usr/bin/true'], {
    timeout: 20_000,
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    throw new Error('Host cannot create the isolation sandbox (bwrap and a systemd user scope are required).')
  }
}
