import { describe, expect, it, vi } from 'vitest'
import { DataError, duplicateOutfit, listOutfits, type AppClient } from './index'

const rpc = (result: { data: unknown; error: { code?: string; message?: string } | null }) => {
  const calls: { fn: string; args: Record<string, unknown> }[] = []
  const client = {
    rpc: vi.fn((fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args })
      return Promise.resolve(result)
    }),
  } as unknown as AppClient
  return { client, calls }
}

describe('listOutfits', () => {
  it('sends the garment filter only when there is one, and the cursor as the server gave it', async () => {
    const a = rpc({ data: [], error: null })
    await listOutfits(a.client, 'published', null, null, 24)
    expect(a.calls[0]!.args).toMatchObject({
      p_garments: null,
      p_match: 'any',
      p_view: 'published',
      p_cursor_id: null,
    })
    await listOutfits(
      a.client,
      'published',
      null,
      { key: '2026-01-01 10:00:00.123456+00', id: 'x' },
      24,
      undefined,
      ['g1', 'g2'],
      'all',
    )
    expect(a.calls[1]!.args).toMatchObject({
      p_garments: ['g1', 'g2'],
      p_match: 'all',
      p_cursor_key: '2026-01-01 10:00:00.123456+00',
      p_cursor_id: 'x',
    })
  })
  it('turns the extra row into a next cursor and never shows it', async () => {
    const row = (id: string) => ({
      id,
      revision: 1,
      title: id,
      favorite: false,
      ratio: '4:5',
      background: null,
      preview_thumb_key: null,
      preview_stale: false,
      layer_count: 1,
      has_draft: false,
      has_published: true,
      updated_at: 't',
      cursor_key: `k${id}`,
    })
    const a = rpc({ data: [row('a'), row('b'), row('c')], error: null })
    const page = await listOutfits(a.client, 'published', null, null, 2)
    expect(page.items.map((i) => i.id)).toEqual(['a', 'b'])
    expect(page.next).toEqual({ key: 'kb', id: 'b' })
  })
})

describe('duplicateOutfit', () => {
  it('passes the client-chosen id and operation, so a retry makes one copy', async () => {
    const a = rpc({ data: { revision: 1, omitted: 2 }, error: null })
    expect(await duplicateOutfit(a.client, 's', 'n', 'o')).toEqual({ revision: 1, omitted: 2 })
    expect(a.calls[0]).toEqual({ fn: 'duplicate_outfit', args: { p_source: 's', p_new: 'n', p_op: 'o' } })
  })
  it('reports a copy with nothing left as a stable code', async () => {
    const a = rpc({ data: null, error: { code: 'P0001', message: 'no_active_garments' } })
    await expect(duplicateOutfit(a.client, 's', 'n', 'o')).rejects.toEqual(
      new DataError('no_active_garments'),
    )
  })
})
