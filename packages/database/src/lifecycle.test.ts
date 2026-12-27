import { describe, expect, it, vi } from 'vitest'
import { DataError, deletionImpact, purgeItem, type AppClient, type DeletionImpact } from './index'

const client = (result: { data: unknown; error: { code?: string; message?: string } | null }) => {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  return {
    calls,
    client: {
      rpc: vi.fn((fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args })
        return Promise.resolve(result)
      }),
    } as unknown as AppClient,
  }
}
const impact: DeletionImpact = {
  item: { id: 'i', revision: 2, archived: true, name: 'Dress' },
  outfits: [],
  links: [],
}

describe('permanent removal client', () => {
  it('hands the previewed impact back unchanged, with the operation key', async () => {
    const a = client({ data: { removedOutfits: ['o'], changedOutfits: [] }, error: null })
    expect(await purgeItem(a.client, 'i', impact, 'op')).toEqual({
      removedOutfits: ['o'],
      changedOutfits: [],
    })
    expect(a.calls[0]).toEqual({ fn: 'purge_item', args: { p_item: 'i', p_observed: impact, p_op: 'op' } })
  })
  it('reads the impact of one garment', async () => {
    const a = client({ data: impact, error: null })
    expect(await deletionImpact(a.client, 'i')).toBe(impact)
    expect(a.calls[0]).toEqual({ fn: 'deletion_impact', args: { p_item: 'i' } })
  })
  it.each(['impact_changed', 'not_archived', 'not_found'] as const)(
    'reports %s as a stable code',
    async (code) => {
      const a = client({ data: null, error: { code: 'P0001', message: code } })
      await expect(purgeItem(a.client, 'i', impact, 'op')).rejects.toEqual(new DataError(code))
    },
  )
})
