/**
 * What an approved issue shows about the factory: one status label, one comment edited in
 * place, and a separate comment per question. Messages are fixed wording: apart from bounded, inert
 * question text, model output, run reasons and host paths are never posted.
 * Reporting never throws, so it cannot change what happens to a run.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const marker = '<!-- factory-status -->'
export const maxRounds = 2
/** Any comment the factory wrote, whichever account posted it. */
export const factoryComment = /^<!-- factory-/
export const questionMarker = (run) => `<!-- factory-question:${run.id}:${run.question.round} -->`
export const questionComment = new RegExp(`^<!-- factory-question:[\\w-]+:[1-${maxRounds}] -->\\n`)
export const states = {
  'in-progress': 'in progress',
  'needs-answer': 'needs your answer',
  'draft-ready': 'draft ready',
  skipped: 'skipped',
  'needs-maintainer': 'needs a maintainer',
  failed: 'failed',
  closed: 'draft closed',
  merged: 'merged',
}
const unlabelled = ['closed', 'merged']
export const statusLabels = Object.keys(states)
  .filter((state) => !unlabelled.includes(state))
  .map((state) => `factory:${state}`)

// Only comments by people with write access count, so a stranger's copy of the marker is ignored.
export const trusted = ['OWNER', 'MEMBER', 'COLLABORATOR']
const label = (name) => encodeURIComponent(name)

async function findComment(api, issue, start) {
  for (let page = 1; page <= 10; page++) {
    const comments = (await api('GET', `/issues/${issue}/comments?per_page=100&page=${page}`)) ?? []
    const found = comments.find((c) => c.body?.startsWith(start) && trusted.includes(c.author_association))
    if (found || comments.length < 100) return found ?? null
  }
  return null
}

async function write(api, issue, state, message) {
  const wanted = unlabelled.includes(state) ? null : `factory:${state}`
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
  const comment = await findComment(api, issue, marker)
  if (!comment) await api('POST', `/issues/${issue}/comments`, { body })
  else if (comment.body !== body) await api('PATCH', `/issues/comments/${comment.id}`, { body })
  return missing
}

/** One line of plain code: no mention, link, reference or markup inside it takes effect. */
const code = (text, length) => `\`${text.replace(/[`<>]/g, ' ').replace(/\s+/g, ' ').slice(0, length)}\``

const questionBody = (run) =>
  [
    `${questionMarker(run)}\n**Factory: question ${run.question.round} of at most ${maxRounds}**`,
    run.question.questions.map((question, i) => `${i + 1}. ${code(question, 300)}`).join('\n'),
    `Reply in one new comment. A maintainer's next comment is taken as the answer${run.scheduled ? ', and work continues at the next wake (every ten minutes)' : `; then run \`pilot recover ${run.id}\` on the factory host`}. Anyone can read this issue: do not post secrets or private data. You can also edit the issue and add \`factory:ready\` again to start over.`,
  ].join('\n\n')

export function createReporter({ api, directory }) {
  const file = join(directory, 'issue-status.json')
  const errors = []
  const saved = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {})
  const save = (key, value) =>
    writeFileSync(file, JSON.stringify({ ...saved(), [key]: value }), { mode: 0o600 })
  return {
    errors,
    /** Posts a run's current question once. True when it is on the issue. */
    async ask(issue, run) {
      const start = questionMarker(run)
      try {
        if (saved()[start]) return true
        if (!(await findComment(api, issue, start)))
          await api('POST', `/issues/${issue}/comments`, { body: questionBody(run) })
        save(start, true)
        return true
      } catch (error) {
        errors.push({ issue, error: error.message })
        return false
      }
    },
    async show(issue, state, message) {
      try {
        const signature = `${state}\n${message}`
        if (saved()[issue] === signature) return
        const missing = await write(api, issue, state, message)
        if (missing) errors.push({ issue, error: missing })
        else save(issue, signature)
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
  const next = waiting ? 'It is picked up once that draft is merged or closed.' : again
  return reporter?.show(issue, 'skipped', `Not picked up: ${code(reason, 300)}\n\n${next}`)
}

const failures = {
  auth: 'a model login failed',
  timeout: 'a model run timed out',
  model: 'a model run failed',
  output: 'a model returned an unusable answer',
  startup: 'the agent could not start',
}

const steps = {
  planning: 'writing the specification',
  implementing: 'writing the change',
  repairing: 'fixing failed checks',
  reviewing: 'independent review',
  checking: 'running the checks',
  capturing: 'taking screenshots',
}
const step = (run) =>
  steps[run.stage] ?? (run.inferred && !run.paths ? 'finding the files to change' : 'starting')

/** Shows where a run of an issue ended up. */
export async function outcome(reporter, run, { waiting = false } = {}) {
  const issue = issueNumber(run.selection)
  if (!reporter || !issue) return
  const details = `Details: \`pilot status ${run.id}\` on the factory host.`
  if (run.publishError) {
    return reporter.show(issue, 'needs-maintainer', `Publishing the draft was refused. ${details}`)
  }
  switch (run.status) {
    case 'active':
      return reporter.show(
        issue,
        'in-progress',
        `Run \`${run.id}\` is working on this. Current step: ${step(run)}.`,
      )
    case 'waiting-answer':
      // Without the question on the issue there is nothing to answer yet; the next wake posts it.
      if (!(await reporter.ask(issue, run))) return
      return reporter.show(
        issue,
        'needs-answer',
        'No code is written yet. Answer the question in the comments to continue.',
      )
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
        ? 'the behavior change has no accepted specification'
        : /sensitive topic/.test(run.reason ?? '')
          ? 'an answer mentions a topic the factory may not handle alone'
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
