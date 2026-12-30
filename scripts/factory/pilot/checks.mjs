/**
 * Acceptance checks on a fresh checkout. Dependencies are installed by the coordinator from the
 * lockfile without lifecycle scripts; the checks, which run agent-written code, get no network
 * and no credentials. The command list is fixed: task text cannot add to it.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runSandboxed } from './sandbox.mjs'

export const profiles = {
  format: ['prettier', '--check', '.'],
  lint: ['eslint', '.'],
  typecheck: ['turbo', 'run', 'typecheck'],
  unit: ['turbo', 'run', 'test'],
  spec: ['openspec', 'validate', '--all', '--strict', '--no-interactive'],
}

const factory = dirname(fileURLToPath(import.meta.url))

function pnpmHome(work) {
  const { packageManager } = JSON.parse(readFileSync(join(work, 'package.json'), 'utf8'))
  const version = /^pnpm@(\d+\.\d+\.\d+)/.exec(packageManager ?? '')?.[1]
  const home = join(
    process.env.COREPACK_HOME || join(homedir(), '.cache/node/corepack'),
    'v1/pnpm',
    version ?? '',
  )
  if (!version || !existsSync(home)) throw new Error('The pinned pnpm is not available from corepack.')
  return home
}

export function install(work) {
  const node = dirname(process.execPath)
  execFileSync(
    join(node, 'corepack'),
    [
      'pnpm',
      'install',
      '--frozen-lockfile',
      '--ignore-scripts',
      '--prefer-offline',
      '--package-import-method=copy',
    ],
    {
      cwd: work,
      env: { PATH: `${node}:/usr/bin:/bin`, HOME: homedir(), CI: '1' },
      stdio: 'ignore',
      timeout: 600_000,
    },
  )
}

/** Run only pinned coordinator tools from an unchanged base, with no egress or credentials. */
export function coordinatorTools(trusted, { prepare = install, exec = runSandboxed } = {}) {
  let installed = false
  return async (work, tool, args) => {
    if (!['openspec', 'prettier'].includes(tool)) throw new Error('Unknown coordinator tool.')
    if (!installed) {
      prepare(trusted)
      installed = true
    }
    return exec(
      {
        readOnly: [
          [dirname(dirname(process.execPath)), '/opt/node'],
          [trusted, '/tooling'],
        ],
        writable: [[work, '/work']],
        cwd: '/work',
        env: { CI: '1', OPENSPEC_TELEMETRY: '0' },
      },
      [`/tooling/node_modules/.bin/${tool}`, ...args],
      { timeoutMs: 120_000 },
    )
  }
}

export async function runChecks(work, { prepare = install, exec = runSandboxed } = {}) {
  let home
  try {
    prepare(work)
    home = pnpmHome(work)
  } catch {
    return [{ name: 'install', ok: false, detail: 'Dependencies could not be installed from the lockfile.' }]
  }
  const results = []
  for (const [name, [tool, ...args]] of Object.entries(profiles)) {
    const result = await exec(
      {
        readOnly: [
          [dirname(dirname(process.execPath)), '/opt/node'],
          [home, '/opt/pnpm'],
          [join(factory, 'shims'), '/opt/shims'],
        ],
        writable: [[work, '/work']],
        cwd: '/work',
        env: {
          PATH: '/opt/shims:/opt/node/bin:/usr/bin:/bin',
          CI: '1',
          OPENSPEC_TELEMETRY: '0',
          TURBO_TELEMETRY_DISABLED: '1',
        },
      },
      [`/work/node_modules/.bin/${tool}`, ...args],
      { timeoutMs: 600_000 },
    )
    const ok = result.code === 0 && !result.stopped
    results.push({
      name,
      ok,
      detail: ok
        ? ''
        : `${result.stopped ?? `exit ${result.code}`}\n${(result.stdout + result.stderr).slice(-2000)}`,
    })
  }
  return results
}
