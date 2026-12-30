/** Decides whether a published draft is verified. Anything missing or stale means it is not. */
import { repository } from '../github.mjs'
import { other } from './roles.mjs'

const workflow = '.github/workflows/ci.yml'

export function evaluate(run, pull, ciRuns) {
  const reasons = []
  const head = pull?.head?.sha
  if (!head) return { status: 'incomplete', head: null, reasons: ['the draft could not be read'] }
  if (head !== run.head) reasons.push('the draft head changed; earlier evidence does not apply')
  if (pull.state !== 'open') reasons.push('the pull request is not open')
  const { review, checks } = run
  if (review?.head !== head || review.provider !== other(run.implementer)) {
    reasons.push('no independent review of this head')
  } else if (review.verdict !== 'pass' || review.findings.some((f) => f.severity === 'blocker')) {
    reasons.push('the review has blockers')
  }
  if (run.plan && review?.specVerdict !== 'pass') reasons.push('no passing specification review')
  if (checks?.head !== head || !checks.results.length) reasons.push('no acceptance evidence for this head')
  else reasons.push(...checks.results.filter((r) => !r.ok).map((r) => `acceptance ${r.name} failed`))

  const trusted = (ciRuns ?? [])
    .filter(
      (ci) =>
        ci.path === workflow &&
        ci.event === 'pull_request' &&
        ci.head_sha === head &&
        ci.head_repository?.full_name === repository,
    )
    .sort((a, b) => b.run_number - a.run_number || b.run_attempt - a.run_attempt)[0]
  if (!trusted) reasons.push('no trusted ci run for this head')
  else if (trusted.status !== 'completed') reasons.push('ci has not finished')
  else if (trusted.conclusion !== 'success') reasons.push(`ci concluded ${trusted.conclusion}`)
  return { status: reasons.length ? 'incomplete' : 'verified', head, ci: trusted?.html_url ?? null, reasons }
}

export async function verify(run, api) {
  if (!run.pull) throw new Error('This run has no published draft.')
  const pull = await api('GET', `/pulls/${run.pull.number}`)
  const head = pull?.head?.sha
  const ci = /^[0-9a-f]{40}$/.test(head ?? '')
    ? await api('GET', `/actions/workflows/ci.yml/runs?event=pull_request&head_sha=${head}`)
    : null
  return evaluate(run, pull, ci?.workflow_runs)
}
