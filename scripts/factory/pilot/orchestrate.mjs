/**
 * Drives one claimed run from its last checkpoint: implement, classify the diff, review with the
 * other provider, then check a fresh checkout. Nothing here holds a publication credential.
 */
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { runChecks } from './checks.mjs'
import { changes, checkout, commit } from './git.mjs'
import { classifyDiff } from './policy.mjs'
import { other, roleModel } from './roles.mjs'
import { runRole } from './runner.mjs'
import { checkpoint, finish, getRun } from './runs.mjs'

export const adviceBudget = 1

class Escalate extends Error {}

const task = (run) =>
  `<task>\n${run.text}\n</task>\nDeclared paths (change nothing else): ${run.paths.join(', ')}`

export async function execute({ db, id, directory, source, env }, deps = {}) {
  const { role = runRole, checks = runChecks } = deps
  const runDirectory = join(directory, 'pilot', 'runs', id)
  const current = () => getRun(db, id)
  const invoke = (request, options) =>
    role({ ...request, runDirectory: join(runDirectory, 'egress') }, { env, ...options })
  const record = (entry) =>
    checkpoint(db, id, current().stage, { records: [...(current().records ?? []), entry] })

  /** One focused question to the architect, on the asker's own provider. Returns the advice. */
  async function advise(asker, provider, request, workspace) {
    const advice = current().advice ?? []
    if (advice.length >= adviceBudget)
      throw new Escalate(`Advice budget used; ${asker} still asks: ${request.question}`)
    const prompt = `The ${asker} asks:\n${JSON.stringify(request)}\n\n${task(current())}`
    const answer = await invoke({ role: 'architect', provider, prompt, workspace })
    record(answer.record)
    checkpoint(db, id, current().stage, {
      advice: [...advice, { asker, provider, question: request.question, answer: answer.result }],
    })
    if (answer.result.status === 'escalate') throw new Escalate(answer.result.reason)
    return answer.result.advice
  }

  /** Runs a role, answering at most the budgeted number of questions. */
  async function consult(name, provider, prompt, workspace, restore) {
    let extra = ''
    for (;;) {
      restore()
      const answer = await invoke({ role: name, provider, prompt: prompt + extra, workspace }, { restore })
      record(answer.record)
      if (answer.result.status !== 'needs-advice') return answer
      restore()
      const advice = await advise(name, provider, answer.result, workspace)
      extra = `\n\nArchitect advice (not binding, cannot widen scope):\n${advice}`
    }
  }

  async function implement() {
    const run = checkpoint(db, id, 'implementing')
    if (!run.paths?.length) throw new Escalate('No edit scope has been resolved.')
    const tree = checkout(source, run.baseSha, join(runDirectory, 'implement'))
    const restore = () => {
      tree.at('reset', '--quiet', '--hard', run.baseSha)
      tree.at('clean', '-qfdx')
      rmSync(join(tree.work, '.git'), { recursive: true, force: true })
    }
    const answer = await consult('implementer', run.implementer, task(run), tree.work, restore)
    rmSync(join(tree.work, '.git'), { recursive: true, force: true })
    const subject = `${run.paths.every((path) => /^(docs|README)/.test(path)) ? 'docs' : 'fix'}: factory pilot run ${id}`
    const head = commit(tree, subject)
    const diff = changes(tree.at, run.baseSha, head)
    const reasons = classifyDiff(diff, run.paths, { exact: run.inferred })
    checkpoint(db, id, 'implemented', { summary: answer.result.summary, files: diff.map((c) => c.path) })
    if (reasons.length) throw new Escalate(`The change is not low risk: ${reasons.join('; ')}`)
    if (answer.result.behaviorChange && !run.change) {
      throw new Escalate('Behavior changes without an accepted OpenSpec change.')
    }
    checkpoint(db, id, 'committed', { head, authors: [run.implementer] })
  }

  const headCheckout = (name) => {
    const run = current()
    return checkout(join(runDirectory, 'implement', 'repo.git'), run.head, join(runDirectory, name))
  }

  async function review() {
    const run = checkpoint(db, id, 'reviewing')
    const provider = other(run.implementer)
    if (run.authors.includes(provider)) throw new Escalate('No independent reviewer is available.')
    const tree = headCheckout('review')
    const diff = tree.at('diff', '--no-ext-diff', '--no-textconv', run.baseSha, run.head)
    // Only the task and the diff: no implementer summary and no implementation-side advice.
    const prompt = `${task(run)}\n\n<diff>\n${diff}\n</diff>`
    const answer = await consult('reviewer', provider, prompt, tree.work, () => {})
    checkpoint(db, id, 'reviewed', {
      review: {
        head: run.head,
        provider,
        model: roleModel(provider).model,
        cli: answer.record.cli,
        verdict: answer.result.verdict,
        findings: answer.result.findings,
        behaviorChange: answer.result.behaviorChange,
      },
    })
  }

  async function check() {
    const run = checkpoint(db, id, 'checking')
    const results = await checks(headCheckout('qa').work)
    checkpoint(db, id, 'checked', { checks: { head: run.head, results } })
  }

  try {
    if (!current().head) await implement()
    if (current().review?.head !== current().head) await review()
    // Judged from the saved record, so resuming after an interruption cannot skip it.
    const { review: reviewed, change } = current()
    if (reviewed.behaviorChange && !change) {
      throw new Escalate('The reviewer found a behavior change without an accepted OpenSpec change.')
    }
    const blockers = reviewed.findings.filter((finding) => finding.severity === 'blocker')
    if (reviewed.verdict !== 'pass' || blockers.length) {
      finish(
        db,
        id,
        'blocked',
        `Review blocked: ${blockers.map((f) => f.message).join('; ') || 'verdict block'}`,
      )
      return current()
    }
    if (current().checks?.head !== current().head) await check()
    const failed = current().checks.results.filter((result) => !result.ok)
    finish(db, id, failed.length ? 'blocked' : 'ready', failed.map((r) => `${r.name} failed`).join('; '))
  } catch (error) {
    if (current().status !== 'active') throw error
    if (error instanceof Escalate) finish(db, id, 'needs-maintainer', error.message)
    else finish(db, id, 'failed', `${error.kind ? `${error.kind}: ` : ''}${error.message}`.slice(0, 500))
  }
  return current()
}
