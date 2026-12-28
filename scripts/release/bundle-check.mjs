// Scans a built bundle for leaked credentials and checks its gzip size against budgets.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

/** Gzip budgets in bytes: a build with a backend address (entry 275 KB, scripts 507 KB) plus headroom. */
export const BUDGET = { entry: 320_000, scripts: 560_000, css: 20_000 }

const walk = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })

const jwtRoles = (text) =>
  [...text.matchAll(/eyJ[\w-]{10,}\.([\w-]{10,})\.[\w-]{10,}/g)].map((m) => {
    try {
      return JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')).role
    } catch {
      return undefined
    }
  })

/** Returns { problems, sizes }. `production` also rejects local addresses. */
export function checkBundle(dir, { production = false, budget = BUDGET } = {}) {
  const problems = []
  const sizes = { entry: 0, scripts: 0, css: 0 }
  let hasClient = false
  for (const file of walk(dir)) {
    if (!/\.(js|css|html|json|webmanifest|map)$/.test(file)) continue
    const text = readFileSync(file, 'utf8')
    const rel = file.slice(dir.length + 1)
    if (/sb_secret_[\w-]{10,}/.test(text)) problems.push(`${rel}: contains a Supabase secret key`)
    if (jwtRoles(text).includes('service_role')) problems.push(`${rel}: contains a service-role token`)
    if (/SERVICE_ROLE_KEY|SUPABASE_SERVICE/.test(text)) problems.push(`${rel}: names a service credential`)
    if (production && /\.js$/.test(file) && /(127\.0\.0\.1|localhost):543\d\d/.test(text))
      problems.push(`${rel}: contains the local backend address`)
    const gz = gzipSync(readFileSync(file)).length
    if (/\.js$/.test(file)) {
      sizes.scripts += gz
      if (text.includes('auth/v1')) hasClient = true
      if (/(^|\/)assets\/index-[^/]+\.js$/.test(rel)) sizes.entry = Math.max(sizes.entry, gz)
    }
    if (/\.css$/.test(file)) sizes.css += gz
  }
  if (sizes.entry === 0) problems.push('no entry script found: was the app built?')
  // Without an address the client constructor always throws, so the minifier drops the client and the sizes are wrong.
  else if (!hasClient)
    problems.push(
      'the Supabase client is missing: build with VITE_SUPABASE_URL set, or the sizes mean nothing',
    )
  for (const k of Object.keys(budget))
    if (sizes[k] > budget[k]) problems.push(`${k} is ${sizes[k]} bytes gzip, over the ${budget[k]} budget`)
  return { problems, sizes }
}

/** The local-address scan applies to production: by flag, or on Vercel's production environment. */
export const isProduction = (argv, env) => argv.includes('--production') || env.VERCEL_ENV === 'production'

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const dir = process.argv[2] ?? 'apps/web/dist'
  const { problems, sizes } = checkBundle(dir, { production: isProduction(process.argv, process.env) })
  console.log(`Bundle (gzip bytes): entry ${sizes.entry}, scripts ${sizes.scripts}, css ${sizes.css}`)
  if (problems.length) {
    console.error('Bundle check failed:\n - ' + problems.join('\n - '))
    process.exit(1)
  }
  console.log('Bundle check passed.')
}
