/**
 * Fail-closed pilot policy. Work is allowed only when it is positively low risk:
 * documentation, isolated tests, or small source fixes outside sensitive areas.
 */
const sensitiveText =
  /\b(auth\w*|oauth|log[- ]?in|sign[- ]?(in|up|out)|session|permissions?|roles?|admin\w*|rls|polic(y|ies)|tenan\w*|isolation|privacy|private|secrets?|tokens?|credentials?|passwords?|security|vulnerab\w*|quotas?|limits?|billing|payments?|migrat\w*|schema|database|supabase|dependenc\w*|upgrade|lockfile|deploy\w*|release\w*|infrastructure|workflows?|ci|factory|delet\w*|purge|shar(e|ed|ing)|production|environment variables?)\b/i

const sensitivePath =
  /(auth|access|session|login|admin|role|quota|capacity|share|sharing|account|delet|purge|lifecycle|database|supabase|privacy|secret|credential|token|migration|factory|release|deploy)/i

const allowed = [
  /^README\.md$/,
  /^docs\/(?!adr\/|SECURITY\.md$|RELEASE\.md$|DATA_MODEL\.md$|FACTORY\.md$|PROGRESS\.md$)[\w./-]+\.md$/,
  /^(apps|packages)\/[\w-]+\/(src|e2e|test|tests)\/[\w./@-]+\.(ts|tsx|css|json|test\.mjs)$/,
]

const forbiddenName = /(^|\/)(\.|package\.json$|[^/]*config[^/]*$|[^/]*\.lock$|[^/]*-lock\.\w+$)/

export const limits = { files: 10, lines: 300, requestChars: 20_000 }

export function pathProblem(path) {
  if (typeof path !== 'string' || path.split('/').includes('..')) return 'unsafe path'
  if (forbiddenName.test(path)) return 'configuration, dependency or hidden file'
  if (!allowed.some((pattern) => pattern.test(path))) return 'outside the low-risk allowlist'
  if (sensitivePath.test(path)) return 'sensitive area'
  return null
}

const within = (path, scope) => path === scope || path.startsWith(`${scope.replace(/\/$/, '')}/`)

/** Classifies the request independently of its file scope. */
export function classifyRequest(text) {
  const reasons = []
  if (!text?.trim()) reasons.push('request is empty')
  if (text?.length > limits.requestChars) reasons.push('request is too long to classify')
  const word = text?.match(sensitiveText)?.[0]
  if (word) reasons.push(`request mentions a sensitive topic: "${word}"`)
  return reasons
}

/** Classifies the request and a nonempty file scope. */
export function classifyPlan(text, paths) {
  const reasons = classifyRequest(text)
  if (!paths?.length) reasons.push('no paths were declared')
  for (const path of paths ?? []) {
    // A declared directory is judged by a representative file inside it.
    const probe = /\.\w+$/.test(path)
      ? path
      : `${path.replace(/\/$/, '')}/x.${path.startsWith('docs') ? 'md' : 'ts'}`
    const problem = pathProblem(probe)
    if (problem) reasons.push(`${path}: ${problem}`)
  }
  return reasons
}

/** Classifies the actual diff. Entries come from `git diff --raw --numstat`. */
export function classifyDiff(changes, declared, { exact = false } = {}) {
  const reasons = []
  if (!changes.length) reasons.push('the change is empty')
  if (changes.length > limits.files) reasons.push(`more than ${limits.files} files changed`)
  let lines = 0
  for (const { path, status, mode, added, removed } of changes) {
    const problem = pathProblem(path)
    if (problem) reasons.push(`${path}: ${problem}`)
    if (!declared.some((scope) => (exact ? path === scope : within(path, scope)))) {
      reasons.push(`${path}: outside the declared paths`)
    }
    if (!['A', 'M'].includes(status)) reasons.push(`${path}: deletions and renames need a maintainer`)
    if (mode !== '100644') reasons.push(`${path}: symlinks and executable files are not allowed`)
    if (added === null) reasons.push(`${path}: binary file`)
    lines += (added ?? 0) + (removed ?? 0)
  }
  if (lines > limits.lines) reasons.push(`more than ${limits.lines} lines changed`)
  return reasons
}
