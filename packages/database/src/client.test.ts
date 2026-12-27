import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAppClient } from './client'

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
