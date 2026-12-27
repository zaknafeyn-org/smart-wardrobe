import { describe, expect, it } from 'vitest'
import type { AppClient } from './client'
import { DataError } from './errors'
import {
  bulkUpdate,
  EMPTY_FILTERS,
  ensureTag,
  getItem,
  listItems,
  toBulkJson,
  toListArgs,
  toPatchJson,
  updateItem,
} from './items'

const row = (id: string, key = `k-${id}`) => ({
  id,
  name: id,
  category_id: 'c',
  subcategory_id: null,
  size: null,
  brand: null,
  location_id: null,
  seasons: ['spring'],
  notes: null,
  favorite: false,
  archived_at: null,
  created_at: 't',
  updated_at: 't',
  revision: 1,
  thumb_key: 'u/r/thumb.webp',
  main_key: 'u/r/main.webp',
  tag_ids: ['t1'],
  color_ids: [],
  palette_keys: ['blue'],
  cursor_key: key,
})
const rpcClient = (result: unknown, seen: { args?: unknown; signal?: AbortSignal } = {}) =>
  ({
    rpc: (_n: string, args: unknown) => {
      seen.args = args
      const p = Promise.resolve(result) as Promise<unknown> & {
        abortSignal: (s: AbortSignal) => Promise<unknown>
      }
      p.abortSignal = (s) => ((seen.signal = s), Promise.resolve(result))
      return p
    },
  }) as unknown as AppClient

describe('toListArgs', () => {
  it('sends empty groups as null so they mean "no filter"', () => {
    const a = toListArgs(EMPTY_FILTERS, 'created_desc', null, 25)
    expect(a).toMatchObject({
      p_archived: false,
      p_search: null,
      p_seasons: null,
      p_tag_ids: null,
      p_color_ids: null,
      p_palette: null,
      p_sizes: null,
      p_location_ids: null,
      p_favorite: null,
      p_usage: null,
      p_cursor_key: null,
      p_cursor_id: null,
      p_limit: 25,
    })
  })
  it('maps every filter and the cursor', () => {
    const a = toListArgs(
      {
        archived: true,
        search: '  linen ',
        categoryId: 'c',
        subcategoryId: 's',
        seasons: ['spring', 'summer'],
        tagIds: ['t'],
        colorIds: ['x'],
        palette: ['blue'],
        size: ' M ',
        locationIds: ['l'],
        favorite: true,
        usage: 'unused',
      },
      'name_asc',
      { key: 'abc', id: 'i' },
      10,
    )
    expect(a).toMatchObject({
      p_archived: true,
      p_search: 'linen',
      p_category: 'c',
      p_subcategory: 's',
      p_seasons: ['spring', 'summer'],
      p_tag_ids: ['t'],
      p_color_ids: ['x'],
      p_palette: ['blue'],
      p_sizes: ['m'],
      p_location_ids: ['l'],
      p_favorite: true,
      p_usage: 'unused',
      p_sort: 'name_asc',
      p_cursor_key: 'abc',
      p_cursor_id: 'i',
    })
  })
})

describe('listItems', () => {
  it('returns limit items and a cursor from the last returned row when more exist', async () => {
    const seen: { args?: unknown } = {}
    const page = await listItems(
      rpcClient({ data: [row('a', 'KA'), row('b', 'KB'), row('c', 'KC')], error: null }, seen),
      EMPTY_FILTERS,
      'created_desc',
      null,
      2,
    )
    expect(page.items.map((i) => i.id)).toEqual(['a', 'b'])
    expect(page.next).toEqual({ key: 'KB', id: 'b' }) // the last row we show, not the look-ahead row
    expect(page.items[0]).toMatchObject({
      categoryId: 'c',
      thumbKey: 'u/r/thumb.webp',
      palette: ['blue'],
      tagIds: ['t1'],
    })
  })
  it('has no cursor on the last page, and tolerates empty data', async () => {
    expect(
      (await listItems(rpcClient({ data: [row('a')], error: null }), EMPTY_FILTERS, 'created_desc', null, 2))
        .next,
    ).toBeNull()
    expect(
      await listItems(rpcClient({ data: null, error: null }), EMPTY_FILTERS, 'created_desc', null, 2),
    ).toEqual({ items: [], next: null })
  })
  it('passes the abort signal so a superseded request is cancelled', async () => {
    const seen: { signal?: AbortSignal } = {}
    const ctl = new AbortController()
    await listItems(
      rpcClient({ data: [], error: null }, seen),
      EMPTY_FILTERS,
      'created_desc',
      null,
      2,
      ctl.signal,
    )
    expect(seen.signal).toBe(ctl.signal)
  })
  it('maps server errors to stable codes', async () => {
    const err = await listItems(
      rpcClient({ data: null, error: { code: '42501', message: 'x' } }),
      EMPTY_FILTERS,
      'created_desc',
      null,
      2,
    ).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DataError)
    expect((err as DataError).code).toBe('forbidden')
  })
})

describe('getItem', () => {
  it('returns the item, null when absent, and throws on error', async () => {
    expect((await getItem(rpcClient({ data: [row('a')], error: null }), 'a'))?.id).toBe('a')
    expect(await getItem(rpcClient({ data: [], error: null }), 'a')).toBeNull()
    expect(await getItem(rpcClient({ data: null, error: null }), 'a')).toBeNull()
    await expect(
      getItem(rpcClient({ data: null, error: { code: 'XX', message: '' } }), 'a'),
    ).rejects.toBeInstanceOf(DataError)
  })
})

describe('edits', () => {
  it('encodes patches with snake_case keys and explicit nulls for clears', () => {
    expect(
      toPatchJson({
        name: null,
        categoryId: 'c',
        seasons: [],
        tagIds: ['t'],
        palette: ['red'],
        locationId: null,
        favorite: true,
        notes: undefined,
      }),
    ).toEqual({
      name: null,
      category_id: 'c',
      seasons: [],
      tag_ids: ['t'],
      palette_keys: ['red'],
      location_id: null,
      favorite: true,
      notes: null,
    })
    expect(toPatchJson({})).toEqual({})
  })
  it('encodes bulk operations', () => {
    expect(
      toBulkJson({
        archived: true,
        addTagIds: ['a'],
        removeTagIds: ['b'],
        categoryId: 'c',
        subcategoryId: null,
        seasons: ['winter'],
        locationId: 'l',
        favorite: false,
      }),
    ).toEqual({
      archived: true,
      add_tag_ids: ['a'],
      remove_tag_ids: ['b'],
      category_id: 'c',
      subcategory_id: null,
      seasons: ['winter'],
      location_id: 'l',
      favorite: false,
    })
  })
  it('returns the new revision and maps stale', async () => {
    expect(await updateItem(rpcClient({ data: 5, error: null }), 'i', 4, { name: 'x' })).toBe(5)
    const e = await updateItem(
      rpcClient({ data: null, error: { code: 'P0001', message: 'stale' } }),
      'i',
      4,
      {},
    ).catch((x: unknown) => x)
    expect((e as DataError).code).toBe('stale')
  })
  it('bulk returns the count and maps a rejected selection', async () => {
    expect(await bulkUpdate(rpcClient({ data: 3, error: null }), ['a'], { favorite: true })).toBe(3)
    const e = await bulkUpdate(
      rpcClient({ data: null, error: { code: 'P0001', message: 'not_found' } }),
      ['a'],
      {},
    ).catch((x: unknown) => x)
    expect((e as DataError).code).toBe('not_found')
  })
})

describe('ensureTag', () => {
  const tagClient = (script: { select: unknown[]; insert: { data?: unknown; error?: unknown } }) => {
    const selects = [...script.select]
    return {
      from: () => ({
        select: () => ({ ilike: () => ({ limit: async () => ({ data: selects.shift() ?? [] }) }) }),
        insert: () => ({ select: () => ({ single: async () => script.insert }) }),
      }),
    } as unknown as AppClient
  }
  it('reuses an existing tag regardless of case and spacing', async () => {
    expect(
      await ensureTag(tagClient({ select: [[{ id: '1', label: 'Linen' }]], insert: {} }), 'o', '  linen '),
    ).toEqual({ id: '1', label: 'Linen' })
  })
  it('creates a missing tag', async () => {
    expect(
      await ensureTag(tagClient({ select: [[]], insert: { data: { id: '2', label: 'Wool' } } }), 'o', 'Wool'),
    ).toEqual({ id: '2', label: 'Wool' })
  })
  it('recovers when a concurrent create wins', async () => {
    const c = tagClient({
      select: [[], [{ id: '3', label: 'Silk' }]],
      insert: { error: { code: '23505', message: '' } },
    })
    expect(await ensureTag(c, 'o', 'Silk')).toEqual({ id: '3', label: 'Silk' })
  })
  it('fails when the duplicate cannot be found, and on other errors', async () => {
    await expect(
      ensureTag(
        tagClient({ select: [[], []], insert: { error: { code: '23505', message: '' } } }),
        'o',
        'Silk',
      ),
    ).rejects.toBeInstanceOf(DataError)
    await expect(
      ensureTag(tagClient({ select: [[]], insert: { error: { code: '42501', message: '' } } }), 'o', 'Silk'),
    ).rejects.toBeInstanceOf(DataError)
  })
})
