import { createHash } from 'node:crypto'
import { github, repository } from '../github.mjs'
import { git } from './git.mjs'
import { classifyPlan, classifyRequest } from './policy.mjs'

export class ScopeError extends Error {}

const hash = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex')

/** Reads the current approval and content of one issue. Missing or contradictory evidence refuses. */
export async function readIssue(number, env, fetcher = fetch) {
  const source = github(env.FACTORY_GITHUB_TOKEN, {
    fetcher,
    maintainers: (env.FACTORY_MAINTAINERS || '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  })
  const approval = await source.detail(number)
  if (approval.disposition !== 'ready') {
    throw new ScopeError(`Issue #${number} is not authorized (${approval.disposition}).`)
  }
  const content = await source.content(number)
  if (content.lastEditedAt !== approval.lastEditedAt) {
    throw new ScopeError(`Issue #${number} changed while it was being read.`)
  }
  return {
    text: `${content.title}\n\n${content.body}`,
    revision: content.lastEditedAt ?? content.createdAt,
  }
}

/**
 * Resolves a selected work item to its approved text.
 * `selection` is `issue:<number>` or a local submission ID from intake.
 */
export async function readScope(selection, { db, env, source, baseSha, fetcher }) {
  const issue = /^issue:([1-9]\d{0,8})$/.exec(selection)
  if (issue) return readIssue(Number(issue[1]), env, fetcher)
  const row = db.prepare('SELECT kind, value FROM submissions WHERE id = ?').get(selection)
  if (!row) throw new ScopeError('Unknown local submission.')
  if (row.kind === 'direct') return { text: row.value, revision: selection }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.value)) throw new ScopeError('Invalid OpenSpec change name.')
  const directory = `openspec/changes/${row.value}`
  try {
    const files = git(['-C', source, 'ls-tree', '-r', '--name-only', baseSha, '--', directory])
      .split('\n')
      .filter((file) => file.endsWith('.md'))
      .sort()
    if (!files.length) throw new Error()
    const text = files.map((file) => git(['-C', source, 'show', `${baseSha}:${file}`])).join('\n\n')
    return { text, revision: baseSha, change: row.value }
  } catch {
    throw new ScopeError(`OpenSpec change ${row.value} is not active at the base commit.`)
  }
}

// Ignore the change-request form's fixed heading, not its answers. Infrastructure
// forms still need a maintainer even when their answers omit policy keywords.
function policyText(selection, text) {
  if (!selection.startsWith('issue:')) return text
  const [title, ...body] = text.split('\n')
  const lines = body.map((line) => line.trimEnd())
  if (lines.includes('### Permissions or cost impact')) {
    throw new ScopeError('Refer to a maintainer: infrastructure forms are not eligible for dispatch.')
  }
  return [title, ...lines.filter((line) => line !== '### Compatibility and migration impact')].join('\n')
}

/** Binds an already-read snapshot; null is reserved for pending scheduled discovery. */
export function bindSnapshot(selection, paths, scope, baseSha) {
  const text = policyText(selection, scope.text)
  const reasons = paths === null ? classifyRequest(text) : classifyPlan(text, paths)
  if (reasons.length) throw new ScopeError(`Refer to a maintainer: ${reasons.join('; ')}`)
  return {
    selection,
    repository,
    paths,
    baseSha,
    text: scope.text,
    change: scope.change ?? null,
    revision: scope.revision,
    scopeHash: hash(repository, selection, scope.revision, scope.text, paths),
  }
}

/** Manual runs require a nonempty explicit scope. */
export async function bindScope(selection, paths, context) {
  return bindSnapshot(selection, paths ?? [], await readScope(selection, context), context.baseSha)
}

/** Rechecks authorization and content against what the run was bound to. */
export async function assertCurrent(bound, context) {
  const scope = await readScope(bound.selection, { ...context, baseSha: bound.baseSha })
  if (hash(repository, bound.selection, scope.revision, scope.text, bound.paths) !== bound.scopeHash) {
    throw new ScopeError('The approved scope changed. Start a new run after it is approved again.')
  }
}
