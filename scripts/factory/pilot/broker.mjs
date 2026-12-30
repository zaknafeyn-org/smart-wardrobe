/**
 * The only code that holds the publisher credential. It can read what it needs, create one
 * run branch and one branch of pictures, open one draft PR, keep a status comment and status labels on an issue and post a
 * question there. There is no merge, ready-for-review, issue edit or release call, and it cannot add the approval label.
 */
import { repository } from '../github.mjs'
import { git } from './git.mjs'
import { other } from './roles.mjs'
import { describeScreens } from './screens.mjs'
import { marker, questionComment, statusLabels } from './status.mjs'

export class PublishError extends Error {}

const [owner] = repository.split('/')
const allowed = [
  ['GET', /^\/rules\/branches\/main$/],
  ['GET', /^\/rulesets\/\d+$/],
  ['GET', /^\/deployments\?per_page=1$/],
  ['GET', /^\/git\/ref\/heads\/factory\/[\w-]+$/],
  ['GET', /^\/pulls\?state=all&base=main&head=[\w%.-]+$/],
  ['GET', /^\/pulls\/\d+$/],
  ['GET', /^\/actions\/workflows\/ci\.yml\/runs\?event=pull_request&head_sha=[0-9a-f]{40}$/],
  ['POST', /^\/pulls$/],
  ['GET', /^\/issues\/\d+\/comments\?per_page=100&page=\d+$/],
  ['GET', /^\/issues\/\d+\/labels$/],
  ['GET', new RegExp(`^/labels/(${statusLabels.map(encodeURIComponent).join('|')})$`)],
  ['DELETE', new RegExp(`^/issues/\\d+/labels/(${statusLabels.map(encodeURIComponent).join('|')})$`)],
  ['POST', /^\/issues\/\d+\/labels$/, (body) => body?.labels?.every((name) => statusLabels.includes(name))],
  [
    'POST',
    /^\/issues\/\d+\/comments$/,
    (body) => body?.body?.startsWith(marker) || questionComment.test(body?.body),
  ],
  ['PATCH', /^\/issues\/comments\/\d+$/, (body) => body?.body?.startsWith(marker)],
]

export function githubApi(token, fetcher = fetch) {
  return async (method, path, body) => {
    const permitted = ([verb, pattern, accepts]) =>
      verb === method && pattern.test(path) && (!accepts || accepts(body))
    if (!allowed.some(permitted)) {
      throw new PublishError(`The broker does not allow ${method} ${path}.`)
    }
    let response
    try {
      response = await fetcher(`https://api.github.com/repos/${repository}${path}`, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
    } catch {
      throw new PublishError('GitHub connection failed or timed out.')
    }
    if (response.status === 404 && method === 'GET') return null
    if (!response.ok) throw new PublishError(`GitHub ${method} failed (HTTP ${response.status}).`)
    return response.json()
  }
}

/** Refuses to publish unless the default branch cannot be changed by this identity. */
export async function checkProtection(api) {
  const rules = (await api('GET', '/rules/branches/main')) ?? []
  const types = new Set(rules.map((rule) => rule.type))
  const missing = ['pull_request', 'non_fast_forward', 'deletion'].filter((type) => !types.has(type))
  if (missing.length)
    throw new PublishError(`main is not protected by rulesets: ${missing.join(', ')} missing.`)
  for (const id of new Set(rules.map((rule) => rule.ruleset_id))) {
    const ruleset = await api('GET', `/rulesets/${id}`)
    if (ruleset?.enforcement !== 'active' || ruleset.current_user_can_bypass !== 'never') {
      throw new PublishError(`The publisher identity may bypass ruleset ${id}, or it is not enforced.`)
    }
  }
  const deployments = await api('GET', '/deployments?per_page=1')
  if (!Array.isArray(deployments) || deployments.length) {
    throw new PublishError('The repository records deployments, so a branch push could trigger one.')
  }
}

/** The only accepted rule. Any extra `true` rule could re-enable a factory branch, so none may exist. */
export function checkHostBuilds(vercelJson) {
  let rules
  try {
    rules = JSON.parse(vercelJson).git.deploymentEnabled
  } catch {
    rules = null
  }
  const off = rules === false || (rules?.['factory/**'] === false && !Object.values(rules).includes(true))
  if (!off) {
    throw new PublishError(
      'vercel.json at this commit does not turn off host builds for factory/** branches.',
    )
  }
}

/** vercel.json as the host will read it: from the commit being pushed. */
export function hostConfig(repoDirectory, commit) {
  try {
    return git([`--git-dir=${repoDirectory}`, 'show', `${commit}:vercel.json`])
  } catch {
    return ''
  }
}

export function pushBranch(repoDirectory, head, branch, token) {
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64')
  // Creates the branch only: the empty lease rejects the push if the ref already exists.
  git(
    [
      `--git-dir=${repoDirectory}`,
      'push',
      '--quiet',
      `--force-with-lease=refs/heads/${branch}:`,
      `https://github.com/${repository}.git`,
      `${head}:refs/heads/${branch}`,
    ],
    {
      env: {
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
        GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
      },
    },
  )
}

/** The evidence a run must hold for its own head before an operator may publish it. */
export function publishable(run, confirm) {
  if (!['ready', 'published'].includes(run.status)) throw new PublishError(`Run is ${run.status}, not ready.`)
  if (!run.head || confirm !== run.head) {
    throw new PublishError('Confirm the exact reviewed commit with --confirm <full head SHA>.')
  }
  const { review, checks } = run
  if (review?.head !== run.head || review.verdict !== 'pass' || review.provider !== other(run.implementer)) {
    throw new PublishError('No passing independent review for this head.')
  }
  if (
    review.findings.some(({ severity }) => severity === 'blocker') ||
    (run.plan && review.specVerdict !== 'pass')
  ) {
    throw new PublishError('The review has blockers or the generated specification was not approved.')
  }
  if (checks?.head !== run.head || !checks.results.length || checks.results.some((result) => !result.ok)) {
    throw new PublishError('Acceptance checks are missing or failing for this head.')
  }
}

const branchName = (run) => `factory/${run.id}`

export function describe(run, { uploaded = false } = {}) {
  const issue = /^issue:(\d+)$/.exec(run.selection)
  const findings = run.review.findings.map((f) => `- ${f.severity}: ${f.message.replace(/[@<>#]/g, ' ')}`)
  return [
    `Factory pilot run \`${run.id}\`. Draft only; a maintainer decides what happens next.`,
    issue ? `Closes #${issue[1]}` : 'Source: local maintainer submission.',
    `Base \`${run.baseSha}\`, head \`${run.head}\`.`,
    `Implementer: ${run.implementer}. Independent review: ${run.review.provider} ${run.review.model} via ${run.review.cli}, ${run.review.verdict}.`,
    ...(run.plan
      ? [
          `OpenSpec: \`openspec/changes/${run.plan.name}\`. Independent specification review: ${run.review.specVerdict}. Review the specification before the code.`,
        ]
      : []),
    ...(run.repairFrom ? ['One local repair was made. Review and acceptance were rerun on this head.'] : []),
    findings.join('\n') || 'No review findings.',
    ...describeScreens(run, repository, uploaded),
    `Local acceptance on a fresh checkout: ${run.checks.results.map((r) => `${r.name} ${r.ok ? 'passed' : 'failed'}`).join(', ')}.`,
    'Not verified until GitHub `ci` succeeds for this head. No physical-device or hosted checks were run.',
  ].join('\n\n')
}

/** Creates a branch once, and accepts an existing one only at the expected commit. */
async function ensureBranch({ api, push, repoDirectory, token }, branch, commit) {
  const remoteHead = async () => (await api('GET', `/git/ref/heads/${branch}`))?.object?.sha ?? null
  let existing = await remoteHead()
  if (!existing) {
    try {
      push(repoDirectory, commit, branch, token)
      existing = commit
    } catch {
      existing = await remoteHead()
      if (!existing) throw new PublishError('The branch push failed; nothing was published.')
    }
  }
  if (existing !== commit) throw new PublishError(`${branch} holds an unexpected commit. Not overwriting it.`)
}

/** Creates or reuses the single draft for a run. Safe to repeat after an ambiguous failure. */
export async function publishDraft({
  run,
  confirm,
  repoDirectory,
  token,
  api,
  authorize,
  push = pushBranch,
  readConfig = hostConfig,
}) {
  publishable(run, confirm)
  checkHostBuilds(readConfig(repoDirectory, run.head))
  await authorize()
  await checkProtection(api)
  const branch = branchName(run)
  const remote = { api, push, repoDirectory, token }
  await ensureBranch(remote, branch, run.head)

  const find = async () => {
    const list = await api(
      'GET',
      `/pulls?state=all&base=main&head=${encodeURIComponent(`${owner}:${branch}`)}`,
    )
    if (!Array.isArray(list)) throw new PublishError('Unable to list pull requests for the run branch.')
    if (!list.length) return null
    const [pull] = list
    if (list.length > 1 || pull.state !== 'open' || !pull.draft || pull.head?.sha !== run.head) {
      throw new PublishError('An unexpected pull request already exists for this branch.')
    }
    return pull
  }

  let pull = await find()
  if (!pull) {
    let uploaded = false
    if (run.screens?.commit) {
      try {
        checkHostBuilds(readConfig(repoDirectory, run.screens.commit))
        await ensureBranch(remote, `${branch}-screens`, run.screens.commit)
        uploaded = true
      } catch {
        // The description says that the pictures are missing; the draft is still useful without them.
      }
    }
    // Approval may have been withdrawn while pushing.
    await authorize()
    try {
      pull = await api('POST', '/pulls', {
        title: `factory: pilot run ${run.id}`,
        head: branch,
        base: 'main',
        body: describe(run, { uploaded }),
        draft: true,
      })
    } catch (error) {
      pull = await find()
      if (!pull) throw error
    }
  }
  return { number: pull.number, url: pull.html_url, head: run.head, branch }
}
