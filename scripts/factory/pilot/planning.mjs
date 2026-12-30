import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { changes } from './git.mjs'
import { classifyRequest } from './policy.mjs'
import { Question } from './questions.mjs'

export class PlanError extends Error {}

const limits = { files: 8, lines: 300, bytes: 24_000 }
const specFile = /^specs\/([a-z0-9]+(?:-[a-z0-9]+)*)\/spec\.md$/
const sensitiveSpecs =
  /\b(access|capacity|sharing|transfer|lifecycle|operations|workspace-tooling|intake|dispatch)\b/
const rootFiles = ['proposal.md', 'design.md', 'tasks.md']
const manifest = '.openspec.yaml'

export const docsOnly = (paths) => paths.every((path) => path === 'README.md' || /^docs(?:\/|$)/.test(path))

export function planName(run) {
  const issue = /^issue:([1-9]\d{0,8})$/.exec(run.selection)
  return issue && run.paths?.length && !docsOnly(run.paths) ? `factory-issue-${issue[1]}` : null
}

export function materialize(work, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(work, path)), { recursive: true })
    writeFileSync(join(work, path), content)
  }
}

function checkOutput(result, message) {
  if (result.code !== 0 || result.stopped) {
    const detail = (result.stdout + result.stderr).trim().slice(-600)
    throw new PlanError(`${message}${detail ? `: ${detail}` : '.'}`)
  }
  return result.stdout
}

/** Scaffold from trusted tooling, allow only new plan files, and freeze the validated contents. */
export async function planIssue({ run, name, tree, tool, invoke }) {
  const directory = `openspec/changes/${name}`
  const seedPath = `${directory}/${manifest}`
  if (tree.at('ls-tree', run.baseSha, '--', directory).trim()) {
    throw new PlanError('An OpenSpec change already exists for this issue. A maintainer must handle it.')
  }
  checkOutput(
    await tool(tree.work, 'openspec', ['new', 'change', name]),
    'OpenSpec could not scaffold the change',
  )
  tree.at('add', '--', seedPath)
  const seed = tree.at('show', `:${seedPath}`)
  const restore = () => {
    tree.at('reset', '--quiet', '--hard', run.baseSha)
    tree.at('clean', '-qfdx')
    rmSync(join(tree.work, '.git'), { recursive: true, force: true })
    materialize(tree.work, { [seedPath]: seed })
  }
  const answer = await invoke(directory, restore)
  if (answer.status === 'needs-info') throw new Question(answer.questions)
  if (answer.status === 'escalate') throw new PlanError(answer.reason)

  tree.at('add', '--all')
  const diff = changes(tree.at, run.baseSha)
  if (diff.length > limits.files || diff.reduce((sum, file) => sum + (file.added ?? 0), 0) > limits.lines) {
    throw new PlanError('The OpenSpec change exceeds its separate file or line cap.')
  }
  let bytes = 0
  const files = {}
  for (const file of diff) {
    const relative = file.path.startsWith(`${directory}/`) ? file.path.slice(directory.length + 1) : ''
    if (
      !(relative === manifest || rootFiles.includes(relative) || specFile.test(relative)) ||
      file.status !== 'A' ||
      file.mode !== '100644' ||
      file.added === null
    ) {
      throw new PlanError('The planner wrote outside its allowed OpenSpec files.')
    }
    const content = tree.at('show', `:${file.path}`)
    bytes += Buffer.byteLength(content)
    if (bytes > limits.bytes) throw new PlanError('The OpenSpec change exceeds its separate size cap.')
    files[file.path] = content
  }
  if (files[seedPath] !== seed) throw new PlanError('The planner changed the OpenSpec manifest.')
  if (answer.status === 'unchanged') {
    if (diff.length !== 1) throw new PlanError('The planner wrote files for a request it judged unchanged.')
    return null
  }
  if (
    answer.status !== 'planned' ||
    rootFiles.some((file) => !files[`${directory}/${file}`]?.trim()) ||
    !Object.keys(files).some((path) => specFile.test(path.slice(directory.length + 1)))
  ) {
    throw new PlanError('The OpenSpec proposal, design, tasks and at least one spec delta are required.')
  }
  const args = ['--type', 'change']
  checkOutput(
    await tool(tree.work, 'openspec', ['validate', name, ...args, '--strict', '--no-interactive']),
    'Strict OpenSpec validation failed',
  )
  const json = checkOutput(
    await tool(tree.work, 'openspec', ['show', name, ...args, '--json', '--deltas-only']),
    'Unable to inspect the OpenSpec deltas',
  )
  let deltas
  try {
    deltas = JSON.parse(json).deltas
  } catch {
    throw new PlanError('OpenSpec did not return readable deltas.')
  }
  if (
    !Array.isArray(deltas) ||
    !deltas.length ||
    deltas.some((delta) => !['ADDED', 'MODIFIED'].includes(delta.operation))
  ) {
    throw new PlanError('Removed or renamed requirements need a maintainer.')
  }
  for (const delta of deltas) {
    const requirement = delta.requirement
    const text = [
      delta.spec,
      requirement?.name,
      requirement?.text,
      ...(requirement?.scenarios ?? []).flatMap(({ name, rawText }) => [name, rawText]),
    ]
      .filter(Boolean)
      .join('\n')
    if (!requirement || sensitiveSpecs.test(delta.spec) || classifyRequest(text).length) {
      throw new PlanError('The OpenSpec delta touches a sensitive contract or cannot be classified.')
    }
  }
  return { name, files }
}
