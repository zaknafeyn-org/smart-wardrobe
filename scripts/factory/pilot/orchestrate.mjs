/**
 * Drives one claimed run from its last checkpoint: implement, classify the diff, review with the
 * other provider, then check a fresh checkout. Nothing here holds a publication credential.
 */
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { coordinatorTools, runChecks } from './checks.mjs'
import { changes, checkout, commit, worktree } from './git.mjs'
import { docsOnly, materialize, PlanError, planIssue, planName } from './planning.mjs'
import { classifyDiff } from './policy.mjs'
import { ask, askingNote, Question, taskText } from './questions.mjs'
import { other, roleModel } from './roles.mjs'
import { runRole } from './runner.mjs'
import { checkpoint, finish, getRun } from './runs.mjs'
import { affectsScreens, takeScreens } from './screens.mjs'

export const adviceBudget = 1

class Escalate extends Error {}

const task = (run) =>
  `<task>\n${taskText(run)}\n</task>\nDeclared paths (change nothing else): ${run.paths.join(', ')}` +
  (run.plan
    ? `\nRead and follow openspec/changes/${run.plan.name}. Its files are frozen; do not edit them.`
    : '')

const hasSpec = (run) => Boolean(run.plan || run.change)

function stageChanges(run, tree) {
  tree.at('add', '--all')
  const diff = changes(tree.at, run.baseSha)
  const planned = run.plan?.files ?? {}
  const spec = diff.filter(({ path }) => Object.hasOwn(planned, path))
  if (
    spec.length !== Object.keys(planned).length ||
    spec.some(
      ({ path, status, mode }) =>
        status !== 'A' || mode !== '100644' || tree.at('show', `:${path}`) !== planned[path],
    )
  ) {
    throw new Escalate('Implementation changed the frozen OpenSpec change.')
  }
  const files = diff.filter(({ path }) => !Object.hasOwn(planned, path))
  const reasons = classifyDiff(files, run.paths, { exact: run.inferred })
  if (reasons.length) throw new Escalate(`The change is not low risk: ${reasons.join('; ')}`)
  return { diff, files }
}

export async function execute({ db, id, directory, source, env, onStage = () => {} }, deps = {}) {
  const { role = runRole, checks = runChecks, picture = takeScreens } = deps
  const runDirectory = join(directory, 'pilot', 'runs', id)
  let trustedTool = deps.tool
  const tool = (...args) => {
    trustedTool ??= coordinatorTools(checkout(source, current().baseSha, join(runDirectory, 'tooling')).work)
    return trustedTool(...args)
  }
  const current = () => getRun(db, id)
  /** A checkpoint that starts a step worth showing on the issue. */
  const begin = async (stage, patch) => {
    const run = checkpoint(db, id, stage, patch)
    await onStage(run)
    return run
  }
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

  async function plan() {
    const run = current()
    const name = planName(run)
    if (!name || run.plan !== undefined) return
    await begin('planning')
    const tree = checkout(source, run.baseSha, join(runDirectory, 'plan'))
    const planned = await planIssue({
      run,
      name,
      tree,
      tool,
      invoke: async (planDirectory, restore) => {
        const answer = await invoke(
          {
            role: 'planner',
            provider: run.implementer,
            workspace: tree.work,
            planDirectory,
            prompt: `${task(run)}\nWrite any OpenSpec proposal only in ${planDirectory}.${askingNote(run)}`,
          },
          { restore },
        )
        record(answer.record)
        return answer.result
      },
    })
    checkpoint(db, id, 'planned', { plan: planned })
  }

  function reset(tree, head) {
    tree.at('reset', '--quiet', '--hard', head)
    tree.at('clean', '-qfdx')
    rmSync(join(tree.work, '.git'), { recursive: true, force: true })
  }

  async function saveCandidate(run, tree, answer, { repair = false } = {}) {
    rmSync(join(tree.work, '.git'), { recursive: true, force: true })
    if (answer.behaviorChange && !hasSpec(run)) {
      throw new Escalate('Behavior changes without an accepted OpenSpec change.')
    }
    const { files } = stageChanges(run, tree)
    const result = await tool(tree.work, 'prettier', [
      '--write',
      '--ignore-unknown',
      '--',
      ...files.map(({ path }) => path),
    ])
    if (result.code !== 0 || result.stopped) {
      const detail = (result.stdout + result.stderr).trim().slice(-600)
      throw new Escalate(`Changed files could not be formatted${detail ? `: ${detail}` : '.'}`)
    }
    const { diff } = stageChanges(run, tree)
    if (repair && !tree.at('diff', '--cached', '--name-only', '-z', run.head, '--')) {
      finish(db, id, 'blocked', 'The repair did not change the checked files.')
      return false
    }
    checkpoint(db, id, repair ? 'repairing' : 'implemented', {
      summary: answer.summary,
      files: diff.map((c) => c.path),
    })
    if (repair) tree.at('reset', '--quiet', '--soft', run.baseSha)
    const subject = `${docsOnly(run.paths) ? 'docs' : 'fix'}: factory pilot run ${id}`
    const head = commit(tree, subject)
    checkpoint(db, id, 'committed', { head, authors: [run.implementer] })
    return true
  }

  async function implement() {
    const run = await begin('implementing')
    if (!run.paths?.length) throw new Escalate('No edit scope has been resolved.')
    const tree = checkout(source, run.baseSha, join(runDirectory, 'implement'))
    const restore = () => {
      reset(tree, run.baseSha)
      if (run.plan) materialize(tree.work, run.plan.files)
    }
    const answer = await consult('implementer', run.implementer, task(run), tree.work, restore)
    await saveCandidate(run, tree, answer.result)
  }

  async function repair(failed) {
    const { head } = current()
    // Spend the repair budget durably before invoking a model. Recovery never repeats it.
    const run = await begin('repairing', { repairFrom: head })
    const tree = worktree(join(runDirectory, 'implement'))
    const restore = () => reset(tree, head)
    restore()
    const diagnostics = failed.map(({ name, detail }) => ({ name, detail: detail?.slice(-2000) }))
    const answer = await invoke(
      {
        role: 'implementer',
        provider: run.implementer,
        workspace: tree.work,
        prompt: `${task(run)}\nOne repair round: fix only the failing checks in scope.\n<check-output>\n${JSON.stringify(diagnostics)}\n</check-output>`,
      },
      { restore },
    )
    record(answer.record)
    if (answer.result.status !== 'done')
      throw new Escalate('The single repair round needs a maintainer decision.')
    return saveCandidate(run, tree, answer.result, { repair: true })
  }

  const headCheckout = (name) => {
    const run = current()
    return checkout(join(runDirectory, 'implement', 'repo.git'), run.head, join(runDirectory, name))
  }

  async function review() {
    const run = await begin('reviewing')
    const provider = other(run.implementer)
    if (run.authors.includes(provider)) throw new Escalate('No independent reviewer is available.')
    const tree = headCheckout('review')
    const diff = tree.at('diff', '--no-ext-diff', '--no-textconv', run.baseSha, run.head)
    // Only the task and the diff: no implementer summary and no implementation-side advice.
    const duty = run.plan
      ? '\nReview the generated proposal and deltas against the approved issue, then check code and tests against that spec. Report specVerdict.'
      : ''
    const prompt = `${task(run)}${duty}\n\n<diff>\n${diff}\n</diff>`
    const answer = await consult('reviewer', provider, prompt, tree.work, () => {})
    checkpoint(db, id, 'reviewed', {
      review: {
        head: run.head,
        provider,
        model: roleModel(provider).model,
        cli: answer.record.cli,
        verdict: answer.result.verdict,
        specVerdict: answer.result.specVerdict,
        findings: answer.result.findings,
        behaviorChange: answer.result.behaviorChange,
      },
    })
  }

  async function check() {
    const run = await begin('checking')
    const results = await checks(headCheckout('qa').work)
    checkpoint(db, id, 'checked', { checks: { head: run.head, results } })
  }

  /** Pictures for the reader. They never change the result of a run. */
  async function show() {
    const { head, files, screens } = current()
    if (screens?.head === head || !affectsScreens(files)) return
    const run = await begin('capturing')
    const repo = join(runDirectory, 'implement', 'repo.git')
    checkpoint(db, id, 'captured', {
      screens: await picture({ run, repo, directory: join(runDirectory, 'screens') }),
    })
  }

  try {
    if (!current().head) {
      await plan()
      await implement()
    }
    for (;;) {
      const { head, repairFrom } = current()
      if (repairFrom === head)
        throw new Escalate('The single repair round was interrupted before saving a new head.')
      if (current().review?.head !== head) await review()
      // Judged from the saved record, so resuming after an interruption cannot skip it.
      const { review: reviewed } = current()
      if (reviewed.behaviorChange && !hasSpec(current())) {
        throw new Escalate('The reviewer found a behavior change without an accepted OpenSpec change.')
      }
      const blockers = reviewed.findings.filter((finding) => finding.severity === 'blocker')
      if (current().plan && reviewed.specVerdict !== 'pass') {
        finish(db, id, 'blocked', 'The generated OpenSpec change has no passing independent review.')
        break
      }
      if (reviewed.verdict !== 'pass' || blockers.length) {
        finish(
          db,
          id,
          'blocked',
          `Review blocked: ${blockers.map((f) => f.message).join('; ') || 'verdict block'}`,
        )
        break
      }
      if (current().checks?.head !== head) await check()
      const failed = current().checks.results.filter((result) => !result.ok)
      if (failed.length && !repairFrom && !failed.some(({ name }) => name === 'install')) {
        if (!(await repair(failed))) break
        continue
      }
      if (!failed.length) await show()
      finish(db, id, failed.length ? 'blocked' : 'ready', failed.map((r) => `${r.name} failed`).join('; '))
      break
    }
  } catch (error) {
    if (current().status !== 'active') throw error
    if (error instanceof Question) ask(db, id, error.questions)
    else if (error instanceof Escalate || error instanceof PlanError)
      finish(db, id, 'needs-maintainer', error.message)
    else finish(db, id, 'failed', `${error.kind ? `${error.kind}: ` : ''}${error.message}`.slice(0, 500))
  }
  return current()
}
