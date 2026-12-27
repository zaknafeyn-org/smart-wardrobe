import type { AppClient } from './client'
import { toDataError } from './errors'
import type { Json } from './types.generated'

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = (typeof SEASONS)[number]
/** Common colors are a fixed list; the UI translates them. Custom colors live in the owner's dictionary. */
export const PALETTE = [
  'black',
  'white',
  'grey',
  'beige',
  'brown',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'navy',
  'purple',
  'pink',
  'multicolor',
] as const
export type PaletteKey = (typeof PALETTE)[number]
/** `used_*` count published outfits only; a draft says nothing about a garment being worn. */
export type ItemSort = 'created_desc' | 'updated_desc' | 'name_asc' | 'name_desc' | 'used_desc' | 'used_asc'
export type UsageFilter = 'any' | 'used' | 'unused'

export interface ItemFilters {
  archived: boolean
  search: string
  categoryId: string | null
  subcategoryId: string | null
  seasons: Season[]
  tagIds: string[]
  colorIds: string[]
  palette: PaletteKey[]
  size: string
  locationIds: string[]
  favorite: boolean
  usage: UsageFilter
}
export const EMPTY_FILTERS: ItemFilters = {
  archived: false,
  search: '',
  categoryId: null,
  subcategoryId: null,
  seasons: [],
  tagIds: [],
  colorIds: [],
  palette: [],
  size: '',
  locationIds: [],
  favorite: false,
  usage: 'any',
}

export interface Item {
  id: string
  name: string | null
  categoryId: string
  subcategoryId: string | null
  size: string | null
  brand: string | null
  locationId: string | null
  seasons: Season[]
  notes: string | null
  favorite: boolean
  archivedAt: string | null
  createdAt: string
  updatedAt: string
  revision: number
  thumbKey: string | null
  mainKey: string | null
  tagIds: string[]
  colorIds: string[]
  palette: PaletteKey[]
}
/** Opaque. The key is the server's text form of the sort value; it is never parsed (a JS Date would drop microseconds). */
export interface Cursor {
  key: string
  id: string
}

const nz = <T>(a: T[]): T[] | null => (a.length ? a : null)

/** Pure mapping from UI filters to RPC arguments. Empty groups mean "no filter" and are sent as null. */
export function toListArgs(f: ItemFilters, sort: ItemSort, cursor: Cursor | null, limit: number) {
  return {
    p_archived: f.archived,
    p_search: f.search.trim() || null,
    p_category: f.categoryId,
    p_subcategory: f.subcategoryId,
    p_seasons: nz(f.seasons),
    p_tag_ids: nz(f.tagIds),
    p_color_ids: nz(f.colorIds),
    p_palette: nz(f.palette),
    p_sizes: f.size.trim() ? [f.size.trim().toLowerCase()] : null,
    p_location_ids: nz(f.locationIds),
    p_favorite: f.favorite ? true : null,
    p_usage: f.usage === 'any' ? null : f.usage,
    p_sort: sort,
    p_cursor_key: cursor?.key ?? null,
    p_cursor_id: cursor?.id ?? null,
    p_limit: limit,
  }
}

type Row = {
  id: string
  name: string | null
  category_id: string
  subcategory_id: string | null
  size: string | null
  brand: string | null
  location_id: string | null
  seasons: string[]
  notes: string | null
  favorite: boolean
  archived_at: string | null
  created_at: string
  updated_at: string
  revision: number
  thumb_key: string | null
  main_key: string | null
  tag_ids: string[]
  color_ids: string[]
  palette_keys: string[]
  cursor_key: string
}
const toItem = (r: Row): Item => ({
  id: r.id,
  name: r.name,
  categoryId: r.category_id,
  subcategoryId: r.subcategory_id,
  size: r.size,
  brand: r.brand,
  locationId: r.location_id,
  seasons: r.seasons as Season[],
  notes: r.notes,
  favorite: r.favorite,
  archivedAt: r.archived_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  revision: r.revision,
  thumbKey: r.thumb_key,
  mainKey: r.main_key,
  tagIds: r.tag_ids,
  colorIds: r.color_ids,
  palette: r.palette_keys as PaletteKey[],
})

export interface Page {
  items: Item[]
  next: Cursor | null
}

/** One page. The server returns limit+1 rows so `next` is exact. `signal` cancels a superseded request. */
export async function listItems(
  c: AppClient,
  f: ItemFilters,
  sort: ItemSort,
  cursor: Cursor | null,
  limit: number,
  signal?: AbortSignal,
): Promise<Page> {
  let q = c.rpc('list_items', toListArgs(f, sort, cursor, limit) as never) // the generated types forbid null for omitted arguments
  if (signal) q = q.abortSignal(signal)
  const { data, error } = await q
  if (error) throw toDataError(error)
  const rows = (data ?? []) as unknown as Row[]
  const items = rows.slice(0, limit).map(toItem)
  const last = rows[limit - 1]
  return { items, next: rows.length > limit && last ? { key: last.cursor_key, id: last.id } : null }
}

/** Active or archived; used by the detail dialog and deep links. Returns null when the item is not the caller's. */
export async function getItem(c: AppClient, id: string): Promise<Item | null> {
  const { data, error } = await c.rpc('list_items', {
    p_id: id,
    p_archived: null as unknown as boolean,
    p_limit: 1,
  })
  if (error) throw toDataError(error)
  const r = ((data ?? []) as unknown as Row[])[0]
  return r ? toItem(r) : null
}

export interface ItemPatch {
  name?: string | null
  categoryId?: string
  subcategoryId?: string | null
  size?: string | null
  brand?: string | null
  locationId?: string | null
  seasons?: Season[]
  notes?: string | null
  favorite?: boolean
  tagIds?: string[]
  colorIds?: string[]
  palette?: PaletteKey[]
}
const SNAKE: Record<keyof ItemPatch, string> = {
  name: 'name',
  categoryId: 'category_id',
  subcategoryId: 'subcategory_id',
  size: 'size',
  brand: 'brand',
  locationId: 'location_id',
  seasons: 'seasons',
  notes: 'notes',
  favorite: 'favorite',
  tagIds: 'tag_ids',
  colorIds: 'color_ids',
  palette: 'palette_keys',
}
export const toPatchJson = (p: ItemPatch): Json =>
  Object.fromEntries(
    (Object.keys(p) as (keyof ItemPatch)[]).map((k) => [SNAKE[k], p[k] === undefined ? null : p[k]]),
  ) as Json

/** Revision-checked. Returns the new revision; a concurrent change raises DataError('stale'). */
export async function updateItem(
  c: AppClient,
  id: string,
  expectedRevision: number,
  patch: ItemPatch,
): Promise<number> {
  const { data, error } = await c.rpc('update_item', {
    p_id: id,
    p_expected: expectedRevision,
    p_patch: toPatchJson(patch),
  })
  if (error) throw toDataError(error)
  return data as number
}

export interface BulkOp {
  archived?: boolean
  favorite?: boolean
  categoryId?: string
  subcategoryId?: string | null
  locationId?: string | null
  seasons?: Season[]
  addTagIds?: string[]
  removeTagIds?: string[]
}
const BULK: Record<keyof BulkOp, string> = {
  archived: 'archived',
  favorite: 'favorite',
  categoryId: 'category_id',
  subcategoryId: 'subcategory_id',
  locationId: 'location_id',
  seasons: 'seasons',
  addTagIds: 'add_tag_ids',
  removeTagIds: 'remove_tag_ids',
}
export const toBulkJson = (o: BulkOp): Json =>
  Object.fromEntries(
    (Object.keys(o) as (keyof BulkOp)[]).map((k) => [BULK[k], o[k] === undefined ? null : o[k]]),
  ) as Json

/** All-or-nothing: one foreign or missing id rejects the whole request. Returns the number of items changed. */
export async function bulkUpdate(c: AppClient, ids: string[], op: BulkOp): Promise<number> {
  const { data, error } = await c.rpc('bulk_update', { p_ids: ids, p_op: toBulkJson(op) })
  if (error) throw toDataError(error)
  return data as number
}

/** Finds or creates a tag by display text, tolerating a concurrent create of the same normalized name. */
export async function ensureTag(
  c: AppClient,
  owner: string,
  label: string,
): Promise<{ id: string; label: string }> {
  const l = label.trim().replace(/\s+/g, ' ')
  const found = async () => {
    const { data } = await c
      .from('tags')
      .select('id, label')
      .ilike('label', l.replace(/[\\%_]/g, '\\$&'))
      .limit(1)
    return data?.find((t) => t.label.toLowerCase() === l.toLowerCase()) ?? null
  }
  const existing = await found()
  if (existing) return existing
  const { data, error } = await c.from('tags').insert({ owner, label: l }).select('id, label').single()
  if (error) {
    if (error.code === '23505') {
      const raced = await found()
      if (raced) return raced
    }
    throw toDataError(error)
  }
  return data
}
