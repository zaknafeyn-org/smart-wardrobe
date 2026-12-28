import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAppClient, reachable } from './client'

afterEach(() => vi.unstubAllGlobals())

describe('the browser client', () => {
  it('asks the browser never to store or reuse any response, for data, storage and functions alike', async () => {
    const f = vi
      .fn()
      .mockResolvedValue(new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', f)
    const c = createAppClient('http://api.test', 'pk')
    await c.from('profiles').select('*')
    await c.storage
      .from('wardrobe')
      .download('u/a/main.webp')
      .catch(() => undefined)
    await c.functions.invoke('anything').catch(() => undefined)
    expect(f.mock.calls.length).toBeGreaterThanOrEqual(3)
    for (const [, init] of f.mock.calls) expect((init as RequestInit).cache).toBe('no-store')
  })
})

describe('reachability', () => {
  it('classifies outcomes', () => {
    expect(reachable({ status: 200 }, true)).toBe(true)
    expect(reachable({ status: 404 }, true)).toBe(true) // the service answered
    expect(reachable({ status: 401 }, true)).toBe(true)
    expect(reachable({ status: 500 }, true)).toBe(false)
    expect(reachable({ status: 503 }, true)).toBe(false)
    expect(reachable({ error: new TypeError('Failed to fetch') }, true)).toBe(false)
    expect(reachable({ error: new TypeError('Failed to fetch') }, false)).toBeNull() // offline is another notice
    expect(reachable({ error: Object.assign(new Error('x'), { name: 'AbortError' }) }, true)).toBeNull()
  })
  it('tells the callback after every request, and still throws the original failure', async () => {
    const seen: boolean[] = []
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response('[]', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('[]', { status: 200 }))
    vi.stubGlobal('fetch', f)
    vi.stubGlobal('navigator', { onLine: true })
    const c = createAppClient('http://api.test', 'pk', (ok) => seen.push(ok))
    // functions are not retried by the library, so each call is one request
    for (let i = 0; i < 4; i++) await c.functions.invoke('anything').catch(() => undefined)
    expect(seen).toEqual([true, false, false, true])
  })
})
