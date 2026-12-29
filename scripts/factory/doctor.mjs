import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { isAbsolute } from 'node:path'

export async function doctor({ env, probeGitHub }) {
  const failures = []
  try {
    const { FACTORY_PI_NODE: node, FACTORY_PI_ENTRY: entry, FACTORY_PI_PROFILE: profile } = env
    if (![node, entry, profile].every((value) => value && isAbsolute(value))) throw new Error()
    mkdirSync(profile, { recursive: true, mode: 0o700 })
    const result = spawnSync(node, [entry, '--agent-dir', profile, '--version'], {
      cwd: profile,
      env: { HOME: profile, PATH: '/usr/bin:/bin' },
      encoding: 'utf8',
      timeout: 10_000,
      maxBuffer: 16_384,
    })
    if (result.status !== 0 || result.stdout.trim() !== '1.11.0') throw new Error()
  } catch {
    failures.push(
      'Pi 1.11.0 did not launch. Check the absolute FACTORY_PI_NODE, FACTORY_PI_ENTRY, and FACTORY_PI_PROFILE paths.',
    )
  }
  try {
    await probeGitHub()
  } catch {
    failures.push(
      'GitHub read preflight failed. Check the repository-scoped read-only token and connectivity.',
    )
  }
  return { mode: 'dry-run', ready: failures.length === 0, failures }
}
