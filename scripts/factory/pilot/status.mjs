/**
 * What an approved issue shows about the factory: one status label and one comment edited in
 * place. Messages are fixed wording: model output, run reasons and host paths are never posted.
 * Reporting never throws, so it cannot change what happens to a run.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const marker = '<!-- factory-status -->'
export const states = {
  'in-progress': 'in progress',
  'draft-ready': 'draft ready',
  skipped: 'skipped',
  'needs-maintainer': 'needs a maintainer',
  failed: 'failed',
  closed: 'draft closed',
}
export const statusLabels = Object.keys(states)
  .filter((state) => state !== 'closed')
  .map((state) => `factory:${state}`)

// Only comments by people with write access count, so a stranger's copy of the marker is ignored.
const trusted = ['OWNER', 'MEMBER', 'COLLABORATOR']
const label = (name) => encodeURIComponent(name)

async function findComment(api, issue) {
  for (let page = 1; page <= 10; page++) {
    const comments = (await api('GET', `/issues/${issue}/comments?per_page=100&page=${page}`)) ?? []
    const found = comments.find((c) => c.body?.startsWith(marker) && trusted.includes(c.author_association))
    if (found || comments.length < 100) return found ?? null
  }
  return null
}

async function write(api, issue, state, message) {
  const wanted = state === 'closed' ? null : `factory:${state}`
  const present = ((await api('GET', `/issues/${issue}/labels`)) ?? []).map((item) => item.name)
  for (const name of statusLabels) {
    if (name !== wanted && present.includes(name))
      await api('DELETE', `/issues/${issue}/labels/${label(name)}`)
  }
  let missing = null
  if (wanted && !present.includes(wanted)) {
    // Adding an unknown label would create it; the maintainer owns the label list.
    if (await api('GET', `/labels/${label(wanted)}`)) {
      await api('POST', `/issues/${issue}/labels`, { labels: [wanted] })
    } else missing = `label ${wanted} does not exist`
  }
  const body = `${marker}\n**Factory: ${states[state]}**\n\n${message}`
  const comment = await findComment(api, issue)
  if (!comment) await api('POST', `/issues/${issue}/comments`, { body })
  else if (comment.body !== body) await api('PATCH', `/issues/comments/${comment.id}`, { body })
  return missing
}

export function createReporter({ api, directory }) {
  const file = join(directory, 'issue-status.json')
  const errors = []
  return {
    errors,
    async show(issue, state, message) {
      try {
        const shown = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
        const signature = `${state}\n${message}`
        if (shown[issue] === signature) return
        const missing = await write(api, issue, state, message)
        if (missing) errors.push({ issue, error: missing })
        else {
          shown[issue] = signature
          writeFileSync(file, JSON.stringify(shown), { mode: 0o600 })
        }
      } catch (error) {
        errors.push({ issue, error: error.message })
      }
    },
  }
}

export const issueNumber = (selection) => Number(/^issue:(\d+)$/.exec(selection ?? '')?.[1]) || null
const again = 'To try again, edit the issue and add `factory:ready` again.'

/** Refusal reasons quote issue text, so they are shown as inert code. */
export function skipped(reporter, issue, reason, waiting = false) {
  const inert = reason.replace(/[`<>]/g, ' ').replace(/\s+/g, ' ').slice(0, 300)
  const next = waiting ? 'It is picked up once that draft is merged or closed.' : again
  return reporter?.show(issue, 'skipped', `Not picked up: \`${inert}\`\n\n${next}`)
}

const failures = {
  auth: 'a model login failed',
  timeout: 'a model run timed out',
  model: 'a model run failed',
  output: 'a model returned an unusable answer',
  startup: 'the agent could not start',
}

/** Shows where a run of an issue ended up. */
export function outcome(reporter, run, { waiting = false } = {}) {
  const issue = issueNumber(run.selection)
  if (!reporter || !issue) return
  const details = `Details: \`pilot status ${run.id}\` on the factory host.`
  if (run.publishError) {
    return reporter.show(issue, 'needs-maintainer', `Publishing the draft was refused. ${details}`)
  }
  switch (run.status) {
    case 'active':
      return reporter.show(issue, 'in-progress', `Run \`${run.id}\` is working on this.`)
    case 'waiting-scope':
      return reporter.show(
        issue,
        'in-progress',
        run.reason === 'Dispatch is paused.'
          ? 'Waiting to start implementation: the factory is paused.'
          : 'Waiting to start implementation: its files overlap an open factory draft.',
      )
    case 'ready':
      return reporter.show(
        issue,
        'in-progress',
        waiting
          ? 'Checked, and waiting to be published: the factory is paused.'
          : `Run \`${run.id}\` is ready to publish.`,
      )
    case 'published':
      return reporter.show(
        issue,
        'draft-ready',
        `${run.pull.url ?? `Draft #${run.pull.number}`} is ready for your review. CI must pass before it counts as verified. Merging closes this issue and deploys.`,
      )
    case 'failed':
      return reporter.show(
        issue,
        'failed',
        `The run failed: ${failures[run.reason?.split(':')[0]] ?? 'see the run details'}. ${details} After fixing the cause, use \`pilot recover ${run.id}\`.`,
      )
    case 'cancelled':
      return reporter.show(issue, 'closed', `The run was cancelled. ${again}`)
    default: {
      const why = /behavior change/i.test(run.reason ?? '')
        ? 'it changes behavior, which the factory cannot deliver yet'
        : run.status === 'blocked'
          ? 'the review or the checks did not pass'
          : 'it is outside what the factory may do alone, or needs a decision'
      return reporter.show(issue, 'needs-maintainer', `The run stopped: ${why}. ${details} ${again}`)
    }
  }
}

/**
 * Preflight only. Removing a label an issue does not have changes nothing, yet GitHub still
 * answers 403 without the write permission.
 */
export async function statusWarnings(api, issue) {
  const warnings = []
  try {
    for (const name of statusLabels) {
      if (!(await api('GET', `/labels/${label(name)}`))) warnings.push(`label ${name} does not exist`)
    }
    if (issue) {
      const present = ((await api('GET', `/issues/${issue}/labels`)) ?? []).map((item) => item.name)
      const absent = statusLabels.find((name) => !present.includes(name))
      try {
        await api('DELETE', `/issues/${issue}/labels/${label(absent)}`)
      } catch (error) {
        if (!/HTTP 404/.test(error.message)) throw error
      }
    }
  } catch (error) {
    warnings.push(`issue status cannot be written: ${error.message}`)
  }
  return warnings
}
