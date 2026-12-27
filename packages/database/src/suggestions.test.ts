import { describe, expect, it } from 'vitest'
import type { AppClient } from './client'
import { DataError } from './errors'
import { suggestForCategory } from './suggestions'

const client = (r: unknown) => ({ rpc: async () => r }) as unknown as AppClient
describe('suggestForCategory', () => {
  it('splits kinds and orders by use then name', async () => {
    const out = await suggestForCategory(
      client({
        data: [
          { kind: 'tag', ref: 'b', uses: 1 },
          { kind: 'brand', ref: 'Zed', uses: '2' },
          { kind: 'tag', ref: 'a', uses: 1 },
          { kind: 'tag', ref: 'c', uses: 5 },
          { kind: 'brand', ref: 'Acme', uses: 2 },
        ],
        error: null,
      }),
      'cat',
    )
    expect(out).toEqual({ tagIds: ['c', 'a', 'b'], brands: ['Acme', 'Zed'] })
  })
  it('tolerates no data and maps errors', async () => {
    expect(await suggestForCategory(client({ data: null, error: null }), 'c')).toEqual({
      tagIds: [],
      brands: [],
    })
    await expect(
      suggestForCategory(client({ data: null, error: { code: '42501', message: '' } }), 'c'),
    ).rejects.toBeInstanceOf(DataError)
  })
})
