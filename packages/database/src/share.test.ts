import { afterEach, describe, expect, it, vi } from 'vitest'
import { handleShare, unavailable, type ShareDeps } from '../../../supabase/functions/_shared/share'
import { digestOf, linkStatus, newSecret, openShare, openShareImage } from './share'

const secret = newSecret()
const sha = async (t: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
const req = (body: unknown, init: RequestInit = {}) =>
  new Request('http://x/functions/v1/resolve-share', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    ...init,
  })
const deps = (over: Partial<ShareDeps> = {}): ShareDeps & { calls: unknown[][] } => {
  const calls: unknown[][] = []
  return {
    calls,
    sha256Hex: sha,
    resolve: async (...a) => (
      calls.push(a),
      {
        state: 'ready',
        ratio: '4:5',
        download: false,
        stamp: 's',
        name: 'Look',
        key: 'must-not-leak',
      } as never
    ),
    fetchObject: async () => new Uint8Array([1, 2, 3]),
    ...over,
  }
}

describe('secrets', () => {
  it('are 43 url-safe characters, never repeat, and are digested to 64 hex characters', async () => {
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newSecret()).not.toBe(secret)
    expect(await digestOf(secret)).toBe(await sha(secret))
    expect(await digestOf(secret)).toMatch(/^[0-9a-f]{64}$/)
  })
  it('classify a link as active, expired or revoked', () => {
    const now = Date.parse('2026-06-01T00:00:00Z')
    expect(linkStatus({ expiresAt: null, revokedAt: null }, now)).toBe('active')
    expect(linkStatus({ expiresAt: '2026-05-01T00:00:00Z', revokedAt: null }, now)).toBe('expired')
    expect(linkStatus({ expiresAt: '2027-01-01T00:00:00Z', revokedAt: null }, now)).toBe('active')
    expect(linkStatus({ expiresAt: null, revokedAt: '2026-05-01T00:00:00Z' }, now)).toBe('revoked')
  })
})

describe('the public handler', () => {
  it('sends the digest and a hashed client, never the secret or the address, and answers a meta request with the projection', async () => {
    const d = deps()
    const r = await handleShare(
      req({ token: secret, rendition: 'meta' }, { headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' } }),
      d,
    )
    expect(r.status).toBe(200)
    const [rendition, digest, client] = d.calls[0] as string[]
    expect(rendition).toBe('meta')
    expect(digest).toBe(await sha(secret))
    expect(client).toMatch(/^[0-9a-f]{16}$/)
    expect(JSON.stringify(d.calls)).not.toContain(secret)
    expect(JSON.stringify(d.calls)).not.toContain('203.0.113.9')
  })
  it('puts the same protective headers on every kind of answer', async () => {
    const answers = [
      await handleShare(req({ token: secret, rendition: 'meta' }), deps()),
      await handleShare(req({ token: 'bad', rendition: 'meta' }), deps()),
      await handleShare(req({ token: secret, rendition: 'image' }), deps()),
      await handleShare(
        req({ token: secret, rendition: 'meta' }),
        deps({ resolve: async () => ({ state: 'throttled' }) }),
      ),
      await handleShare(
        req({ token: secret, rendition: 'meta' }),
        deps({
          resolve: async () => {
            throw new Error('db down')
          },
        }),
      ),
    ]
    for (const r of answers) {
      expect(r.headers.get('cache-control')).toContain('no-store')
      expect(r.headers.get('referrer-policy')).toBe('no-referrer')
      expect(r.headers.get('x-robots-tag')).toContain('noindex')
      expect(r.headers.get('x-content-type-options')).toBe('nosniff')
      expect(r.headers.get('content-security-policy')).toContain("default-src 'none'")
    }
    expect(answers.map((r) => r.status)).toEqual([200, 404, 200, 429, 503])
    expect(answers[2]!.headers.get('content-type')).toBe('image/webp')
    expect(answers[3]!.headers.get('retry-after')).toBe('60')
  })
  it('drops any key that is not on the response allowlist, whatever the database returned', async () => {
    const r = await handleShare(req({ token: secret, rendition: 'meta' }), deps())
    expect(await r.json()).toEqual({
      state: 'ready',
      ratio: '4:5',
      download: false,
      stamp: 's',
      name: 'Look',
    })
  })
  it('answers every unavailable link with the same bytes as an invented token', async () => {
    const same = async (r: Response) => `${r.status}|${await r.text()}|${[...r.headers].sort().join(',')}`
    const invented = await same(await handleShare(req({ token: 'x'.repeat(10), rendition: 'meta' }), deps()))
    expect(invented).toBe(await same(unavailable()))
    for (const state of ['unavailable', 'weird', '']) {
      expect(
        await same(
          await handleShare(
            req({ token: secret, rendition: 'meta' }),
            deps({ resolve: async () => ({ state }) }),
          ),
        ),
      ).toBe(invented)
    }
    // the picture vanished from storage between the lookup and the read
    expect(
      await same(
        await handleShare(
          req({ token: secret, rendition: 'image' }),
          deps({ fetchObject: async () => null }),
        ),
      ),
    ).toBe(invented)
    expect(
      await same(
        await handleShare(
          req({ token: secret, rendition: 'image' }),
          deps({ resolve: async () => ({ state: 'ready' }) }),
        ),
      ),
    ).toBe(invented)
  })
  it('shows a refresh state for meta, and no bytes for the image', async () => {
    const refreshing = deps({ resolve: async () => ({ state: 'refreshing' }) })
    expect((await handleShare(req({ token: secret, rendition: 'meta' }), refreshing)).status).toBe(200)
    const img = await handleShare(req({ token: secret, rendition: 'image' }), refreshing)
    expect(img.status).toBe(409)
    expect(await img.json()).toEqual({ state: 'refreshing' })
  })
  it('refuses what is not a well-formed POST without asking the database', async () => {
    const d = deps()
    for (const bad of [
      req('not json'),
      req({ rendition: 'meta' }),
      req({ token: 7, rendition: 'meta' }),
      req({ token: secret, rendition: 'raw' }),
      req({ token: secret + 'x', rendition: 'meta' }),
      req('x'.repeat(600)),
      req({ token: secret, rendition: 'meta' }, { headers: { 'content-length': '9999' } }),
    ])
      expect((await handleShare(bad, d)).status).toBe(404)
    expect((await handleShare(new Request('http://x', { method: 'GET' }), d)).status).toBe(405)
    expect((await handleShare(new Request('http://x', { method: 'OPTIONS' }), d)).status).toBe(204)
    expect(d.calls).toHaveLength(0)
  })
})

describe('opening a share from the browser', () => {
  afterEach(() => vi.unstubAllGlobals())
  const stub = (status: number, body: unknown, type = 'application/json') =>
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(typeof body === 'string' ? body : JSON.stringify(body), {
            status,
            headers: { 'content-type': type },
          }),
      ),
    )
  it('posts the secret in the body, with no credentials, referrer or cache, never in the URL', async () => {
    stub(200, { state: 'ready', ratio: '4:5', download: false, stamp: 'a' })
    await openShare('http://api', secret)
    const [url, init] = (fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!
    expect(url).toBe('http://api/functions/v1/resolve-share')
    expect(url).not.toContain(secret)
    expect(init).toMatchObject({
      method: 'POST',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
    })
    expect(JSON.parse(init.body as string)).toEqual({ token: secret, rendition: 'meta' })
  })
  it('maps each failure to a state the page can show', async () => {
    for (const [status, state] of [
      [404, 'unavailable'],
      [429, 'throttled'],
      [409, 'refreshing'],
      [503, 'error'],
    ] as const) {
      stub(status, { state: 'x' })
      expect(await openShare('http://api', secret)).toEqual({ state })
    }
    stub(200, { state: 'refreshing' })
    expect(await openShare('http://api', secret)).toEqual({ state: 'refreshing' })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )
    expect(await openShare('http://api', secret)).toEqual({ state: 'error' })
    expect(await openShareImage('http://api', secret)).toEqual({ state: 'error' })
  })
  it('returns the picture only when the answer is a WebP', async () => {
    stub(200, 'RIFF', 'image/webp')
    expect(await openShareImage('http://api', secret)).toBeInstanceOf(Blob)
    stub(200, 'x', 'text/html')
    expect(await openShareImage('http://api', secret)).toEqual({ state: 'error' })
    stub(404, { state: 'unavailable' })
    expect(await openShareImage('http://api', secret)).toEqual({ state: 'unavailable' })
  })
})
