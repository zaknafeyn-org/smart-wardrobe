import { describe, expect, it, vi } from 'vitest'
import { getAppMeta } from './app-meta'
import type { AppClient } from './client'
import { createAppClient } from './client'

const fake = (result: { data: unknown; error: unknown }) =>
  ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: vi.fn().mockResolvedValue(result) }) }) }),
  }) as unknown as AppClient

describe('getAppMeta', () => {
  it('returns the row', async () => {
    expect(await getAppMeta(fake({ data: { key: 'k', value: 'v' }, error: null }), 'k')).toEqual({
      key: 'k',
      value: 'v',
    })
  })
  it('returns null when absent', async () => {
    expect(await getAppMeta(fake({ data: null, error: null }), 'k')).toBeNull()
  })
  it('throws a stable error without leaking details', async () => {
    await expect(
      getAppMeta(fake({ data: null, error: { code: '42501', message: 'secret detail' } }), 'k'),
    ).rejects.toThrow('app_meta read failed: 42501')
  })
})
describe('createAppClient', () => {
  it('rejects missing configuration', () => {
    expect(() => createAppClient('', 'x')).toThrow()
  })
})
