// Fails a build whose environment could leak or point a preview at production. Pure checks plus a thin CLI.
import { pathToFileURL } from 'node:url'

const jwtRole = (v) => {
  const m = /^eyJ[\w-]+\.([\w-]+)\.[\w-]+$/.exec(v ?? '')
  if (!m) return null
  try {
    return JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')).role ?? null
  } catch {
    return null
  }
}

/** Returns a list of problems; empty means the environment is acceptable. */
export function checkEnv(env) {
  const problems = []
  for (const [k, v] of Object.entries(env)) {
    if (!k.startsWith('VITE_')) continue
    if (/service|secret|private|admin_key/i.test(k))
      problems.push(`${k}: a browser variable must not carry a secret (its name suggests one)`)
    if (/^sb_secret_/.test(v ?? '') || jwtRole(v) === 'service_role')
      problems.push(`${k}: the value is an elevated Supabase key; browser variables are public`)
  }
  const url = env.VITE_SUPABASE_URL ?? ''
  const onHost = env.VERCEL_ENV !== undefined && env.VERCEL_ENV !== ''
  if (
    env.VERCEL_ENV === 'preview' &&
    env.PRODUCTION_SUPABASE_REF &&
    url.includes(env.PRODUCTION_SUPABASE_REF)
  )
    problems.push('a preview build resolves to the production backend')
  if (onHost && !url) problems.push('VITE_SUPABASE_URL is not set')
  if (onHost && /127\.0\.0\.1|localhost/.test(url)) problems.push('a hosted build points at a local backend')
  if (env.VERCEL_ENV === 'production') {
    if (!url.startsWith('https://')) problems.push('the production backend address must use https')
    const key = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
    if (!key || /replace-with/.test(key)) problems.push('the publishable key is missing or a placeholder')
    if (!env.PRODUCTION_SUPABASE_REF || !url.includes(env.PRODUCTION_SUPABASE_REF))
      problems.push('PRODUCTION_SUPABASE_REF is missing or does not match VITE_SUPABASE_URL')
  }
  return problems
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const problems = checkEnv(process.env)
  if (problems.length) {
    console.error('Environment guard failed:\n - ' + problems.join('\n - '))
    process.exit(1)
  }
  console.log('Environment guard passed.')
}
