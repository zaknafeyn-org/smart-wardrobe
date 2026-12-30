/**
 * The only tools a model receives: file access confined to one directory.
 * There is deliberately no shell, process or network tool.
 */
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

const maxRead = 100_000
const maxWrite = 200_000

export function confine(root, path) {
  if (typeof path !== 'string' || path.includes('\0')) throw new Error('Invalid path.')
  const base = realpathSync(root)
  const target = resolve(base, path || '.')
  const inside = relative(base, target)
  if (inside === '..' || inside.startsWith(`..${sep}`) || resolve(inside) === inside) {
    throw new Error('Path is outside the workspace.')
  }
  if (inside.split(sep).includes('.git')) throw new Error('Git metadata is not accessible.')
  let current = base
  for (const part of inside.split(sep).filter(Boolean)) {
    current = join(current, part)
    let stat
    try {
      stat = lstatSync(current)
    } catch {
      break
    }
    if (stat.isSymbolicLink()) throw new Error('Symbolic links are not followed.')
  }
  return target
}

const skipped = new Set(['.git', 'node_modules', 'dist', 'coverage', '.turbo'])

function* walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (skipped.has(entry.name)) continue
    const path = join(directory, entry.name)
    if (entry.isDirectory()) yield* walk(path)
    else if (entry.isFile()) yield path
  }
}

function writable(root, path, content) {
  if (content.length > maxWrite) throw new Error('File is too large.')
  const target = confine(root, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
  return `Wrote ${path}`
}

const text = { type: 'string' }
const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

export const tools = [
  {
    name: 'list_files',
    description: 'List files under a workspace directory ("." for the root).',
    parameters: object({ path: text }),
    run(root, { path }) {
      const base = realpathSync(root)
      const files = []
      for (const file of walk(confine(root, path))) {
        files.push(relative(base, file))
        if (files.length === 500) return `${files.join('\n')}\n(truncated)`
      }
      return files.join('\n')
    },
  },
  {
    name: 'read_file',
    description: 'Read a text file in the workspace.',
    parameters: object({ path: text }),
    run(root, { path }) {
      const content = readFileSync(confine(root, path), 'utf8')
      return content.length > maxRead ? `${content.slice(0, maxRead)}\n(truncated)` : content
    },
  },
  {
    name: 'search',
    description: 'Find lines containing a literal string under a workspace directory.',
    parameters: object({ path: text, query: text }),
    run(root, { path, query }) {
      const base = realpathSync(root)
      const hits = []
      for (const file of walk(confine(root, path))) {
        if (lstatSync(file).size > 1_000_000) continue
        readFileSync(file, 'utf8')
          .split('\n')
          .forEach((line, index) => {
            if (hits.length < 200 && line.includes(query)) {
              hits.push(`${relative(base, file)}:${index + 1}: ${line.slice(0, 200)}`)
            }
          })
      }
      return hits.join('\n') || 'No matches.'
    },
  },
  {
    name: 'write_file',
    description: 'Create or overwrite a workspace file.',
    writes: true,
    parameters: object({ path: text, content: text }),
    run: (root, { path, content }) => writable(root, path, content),
  },
  {
    name: 'replace_in_file',
    description: 'Replace one exact, unique occurrence of text in a workspace file.',
    writes: true,
    parameters: object({ path: text, old: text, replacement: text }),
    run(root, { path, old, replacement }) {
      const content = readFileSync(confine(root, path), 'utf8')
      const parts = content.split(old)
      if (!old || parts.length !== 2) throw new Error('The old text must occur exactly once.')
      return writable(root, path, parts.join(replacement))
    },
  },
]

/** Tools for a role, with a call budget. Writers exist only when the environment allows them. */
export function toolset({
  FACTORY_WORKSPACE: root,
  FACTORY_TOOL_MODE: mode,
  FACTORY_TOOL_BUDGET: budget,
  FACTORY_WRITE_SCOPE: scope,
}) {
  if (!root) throw new Error('FACTORY_WORKSPACE is required.')
  let left = Number(budget) || 0
  return tools
    .filter((tool) => mode === 'write' || !tool.writes)
    .map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
      call(args) {
        if (left-- <= 0) throw new Error('Tool budget exhausted. Return your final answer now.')
        if (scope && tool.writes) {
          const base = confine(root, scope)
          if (!confine(root, args.path).startsWith(`${base}${sep}`))
            throw new Error('Path is outside the write scope.')
        }
        return tool.run(root, args)
      },
    }))
}
