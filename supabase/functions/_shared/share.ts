// The public read of a share link (ADR 0010). Pure over injected adapters so tests can drive it without a network.
// Everything answers the same way for an invalid, revoked, expired, deleted, suspended or unpublished link.

export type Rendition = 'meta' | 'image'
export type Resolved = { state: string; [k: string]: unknown }
export interface ShareDeps {
  /** Calls resolve_share / resolve_share_image with the service role. Throws on a transport error. */
  resolve(rendition: Rendition, digestHex: string, client: string): Promise<Resolved>
  /** Bytes of a private object, or null when it is gone. */
  fetchObject(key: string): Promise<Uint8Array | null>
  sha256Hex(text: string): Promise<string>
}

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store, max-age=0',
  Pragma: 'no-cache',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'cross-origin',
}
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...HEADERS, 'Content-Type': 'application/json', ...extra },
  })
/** The one answer for every link that cannot be shown. */
export const unavailable = () => json({ state: 'unavailable' }, 404)

/** The only keys a visitor can ever receive. The database builds the projection; this is the second lock. */
const ALLOWED = [
  'state',
  'ratio',
  'download',
  'stamp',
  'name',
  'description',
  'mood',
  'occasion',
  'seasons',
  'tags',
  'garments',
]
const project = (r: Resolved): Resolved =>
  Object.fromEntries(Object.entries(r).filter(([k]) => ALLOWED.includes(k))) as Resolved

export const TOKEN = /^[A-Za-z0-9_-]{43}$/
const MAX_BODY = 512

export async function handleShare(req: Request, deps: ShareDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS })
  if (req.method !== 'POST') return json({ state: 'unavailable' }, 405)
  try {
    const declared = Number(req.headers.get('content-length') ?? '0')
    if (declared > MAX_BODY) return unavailable()
    const text = await req.text()
    if (text.length > MAX_BODY) return unavailable()
    let body: { token?: unknown; rendition?: unknown }
    try {
      body = JSON.parse(text)
    } catch {
      return unavailable()
    }
    const rendition = body.rendition === 'image' ? 'image' : body.rendition === 'meta' ? 'meta' : null
    if (!rendition || typeof body.token !== 'string' || !TOKEN.test(body.token)) return unavailable()

    // the address is hashed before it goes anywhere, and only to count requests
    const forwarded = (req.headers.get('x-forwarded-for') ?? req.headers.get('cf-connecting-ip') ?? '')
      .split(',')[0]!
      .trim()
    const client = (await deps.sha256Hex(`client|${forwarded}`)).slice(0, 16)
    const r = await deps.resolve(rendition, await deps.sha256Hex(body.token), client)

    if (r.state === 'throttled') return json({ state: 'throttled' }, 429, { 'Retry-After': '60' })
    if (r.state === 'refreshing') return json({ state: 'refreshing' }, rendition === 'meta' ? 200 : 409)
    if (r.state !== 'ready') return unavailable()
    if (rendition === 'meta') return json(project(r))
    const bytes = typeof r.key === 'string' ? await deps.fetchObject(r.key) : null
    if (!bytes) return unavailable()
    return new Response(bytes as unknown as BodyInit, {
      status: 200,
      headers: { ...HEADERS, 'Content-Type': 'image/webp', 'Content-Length': String(bytes.length) },
    })
  } catch {
    return json({ state: 'error' }, 503)
  }
}
