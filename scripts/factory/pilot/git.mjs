import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

// Hooks, user configuration and prompts are disabled: the work tree is written by an agent.
const safe = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'core.symlinks=true']
const environment = {
  PATH: '/usr/bin:/bin',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_TERMINAL_PROMPT: '0',
}

export function git(args, { env = {}, cwd } = {}) {
  return execFileSync('git', [...safe, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...environment, ...env },
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 120_000,
  })
}

/** Fetches the default branch with the operator's own git access and returns its SHA. */
export function fetchBase(source) {
  execFileSync('git', ['-C', source, 'fetch', '--quiet', 'origin', 'main'], { timeout: 60_000 })
  return git(['-C', source, 'rev-parse', '--verify', 'refs/remotes/origin/main^{commit}']).trim()
}

export function worktree(directory) {
  const repo = join(directory, 'repo.git')
  const work = join(directory, 'work')
  return { repo, work, at: (...args) => git([`--git-dir=${repo}`, `--work-tree=${work}`, ...args]) }
}

/** A disposable checkout whose git directory is kept outside the agent-visible work tree. */
export function checkout(source, sha, directory) {
  rmSync(directory, { recursive: true, force: true })
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const tree = worktree(directory)
  git([
    'clone',
    '--quiet',
    '--no-hardlinks',
    '--no-checkout',
    `--separate-git-dir=${tree.repo}`,
    source,
    tree.work,
  ])
  tree.at('checkout', '--quiet', '--detach', sha)
  rmSync(join(tree.work, '.git'), { force: true })
  return tree
}

export function changes(at, base, head) {
  const revisions = head ? [base, head] : ['--cached', base]
  const raw = at('diff', '--raw', '--no-renames', '-z', ...revisions, '--').split('\0')
  const stats = new Map(
    at('diff', '--numstat', '--no-renames', '-z', ...revisions, '--')
      .split('\0')
      .filter(Boolean)
      .map((line) => {
        const [added, removed, path] = line.split('\t')
        return [path, added === '-' ? [null, null] : [Number(added), Number(removed)]]
      }),
  )
  const result = []
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const [, newMode, , , status] = raw[i].split(' ')
    const path = raw[i + 1]
    const [added, removed] = stats.get(path) ?? [null, null]
    result.push({ path, status, mode: status === 'D' ? '100644' : newMode, added, removed })
  }
  return result
}

export function commit({ at }, message) {
  at('add', '--all')
  at(
    '-c',
    'user.name=smart-wardrobe-factory',
    '-c',
    'user.email=factory@invalid',
    'commit',
    '--quiet',
    '--allow-empty',
    '--no-verify',
    '-m',
    message,
  )
  return at('rev-parse', 'HEAD').trim()
}
