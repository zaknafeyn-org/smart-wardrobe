import { dirname, basename, join } from 'node:path'
import { checkout, git } from './git.mjs'
import { limits, pathProblem } from './policy.mjs'
import { askingNote, taskText } from './questions.mjs'
import { runRole } from './runner.mjs'
import { ScopeError } from './scope.mjs'

const segment = /^[\w@-][\w.@-]*$/

/** Infer only literal files; Git tree modes rule out symlinks, submodules and directories. */
export function exactPaths(paths, { source, baseSha }) {
  if (
    !Array.isArray(paths) ||
    !paths.length ||
    paths.length > limits.files ||
    new Set(paths).size !== paths.length
  ) {
    throw new ScopeError(`Discovery must identify between 1 and ${limits.files} distinct files.`)
  }
  for (const path of paths) {
    if (pathProblem(path) || !path.split('/').every((part) => segment.test(part))) {
      throw new ScopeError('Discovery proposed a noncanonical or disallowed file path.')
    }
    const parent = dirname(path)
    const ls = (...args) => git(['-C', source, '--literal-pathspecs', 'ls-tree', '-z', ...args])
    if (parent !== '.' && !ls('-d', baseSha, '--', parent).startsWith('040000 tree ')) {
      throw new ScopeError('Discovery proposed a file outside an existing directory.')
    }
    const entry = ls(parent === '.' ? baseSha : `${baseSha}:${parent}`, '--', basename(path))
    if (entry && !entry.startsWith('100644 blob ')) {
      throw new ScopeError('Discovery proposed a path that is not an ordinary file.')
    }
  }
  return [...paths].sort()
}

export async function discover({ run, directory, source, env }, role = runRole) {
  const root = join(directory, 'pilot', 'runs', run.id)
  const { work } = checkout(source, run.baseSha, join(root, 'discovery'))
  return role(
    {
      role: 'discovery',
      provider: run.implementer,
      prompt: `<task>\n${taskText(run)}\n</task>${askingNote(run)}`,
      workspace: work,
      runDirectory: join(root, 'egress'),
    },
    { env },
  )
}
