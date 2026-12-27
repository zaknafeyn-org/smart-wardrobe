import type { Composition } from '@smart-wardrobe/domain'
import type { AppClient } from './client'
import { toDataError } from './errors'
import type { Season } from './items'

export interface OutfitMeta {
  title: string | null
  description: string | null
  mood: string | null
  occasion: string | null
  seasons: Season[]
  favorite: boolean
  tagIds: string[]
}
export const EMPTY_META: OutfitMeta = {
  title: null,
  description: null,
  mood: null,
  occasion: null,
  seasons: [],
  favorite: false,
  tagIds: [],
}

/** One version of an outfit as the editor works with it. */
export interface OutfitDoc {
  composition: Composition
  meta: OutfitMeta
  /** Stored preview of a publication; null for drafts. */
  previewKey: string | null
  previewThumbKey: string | null
  /** A garment image changed after the preview was made; republishing refreshes it. */
  previewStale: boolean
  updatedAt: string
  publishedAt: string | null
}
export interface OutfitRecord {
  id: string
  /** Changes with every draft save, so a stale writer is detected. Send it back as `expected`. */
  revision: number
  draft: OutfitDoc | null
  published: OutfitDoc | null
}
export interface OutfitCard {
  id: string
  revision: number
  title: string | null
  favorite: boolean
  ratio: Composition['aspectRatio']
  background: string | null
  previewThumbKey: string | null
  previewStale: boolean
  layerCount: number
  hasDraft: boolean
  hasPublished: boolean
  updatedAt: string
}
export type OutfitView = 'published' | 'drafts'
/** Opaque. The key is the server's text form of the sort value and is never parsed. */
export interface OutfitCursor {
  key: string
  id: string
}
export interface OutfitPage {
  items: OutfitCard[]
  next: OutfitCursor | null
}

interface CardRow {
  id: string
  revision: number
  title: string | null
  favorite: boolean
  ratio: Composition['aspectRatio']
  background: string | null
  preview_thumb_key: string | null
  preview_stale: boolean
  layer_count: number
  has_draft: boolean
  has_published: boolean
  updated_at: string
  cursor_key: string
}

export async function listOutfits(
  c: AppClient,
  view: OutfitView,
  favorite: boolean | null,
  cursor: OutfitCursor | null,
  limit: number,
  signal?: AbortSignal,
  /** Only outfits with any of these garments (at most ten), or with all of them when `match` is 'all'. */
  garments: string[] = [],
  match: 'any' | 'all' = 'any',
): Promise<OutfitPage> {
  const args = {
    p_view: view,
    p_favorite: favorite,
    p_cursor_key: cursor?.key ?? null,
    p_cursor_id: cursor?.id ?? null,
    p_limit: limit,
    p_garments: garments.length ? garments : null,
    p_match: match,
  }
  let q = c.rpc('list_outfits', args as never)
  if (signal) q = q.abortSignal(signal)
  const { data, error } = await q
  if (error) throw toDataError(error)
  const rows = (data ?? []) as unknown as CardRow[]
  const items = rows.slice(0, limit).map((r): OutfitCard => ({
    id: r.id,
    revision: r.revision,
    title: r.title,
    favorite: r.favorite,
    ratio: r.ratio,
    background: r.background,
    previewThumbKey: r.preview_thumb_key,
    previewStale: r.preview_stale,
    layerCount: r.layer_count,
    hasDraft: r.has_draft,
    hasPublished: r.has_published,
    updatedAt: r.updated_at,
  }))
  const last = rows[limit - 1]
  return { items, next: rows.length > limit && last ? { key: last.cursor_key, id: last.id } : null }
}

/** Null when the outfit does not exist or is not the caller's. */
export async function getOutfit(c: AppClient, id: string): Promise<OutfitRecord | null> {
  const { data, error } = await c.rpc('get_outfit', { p_id: id })
  if (error) throw toDataError(error)
  return (data as unknown as OutfitRecord | null) ?? null
}

/**
 * Saves the draft and returns the new revision. `expected` is the revision last seen (0 for a new outfit) and `op` is
 * unique per save attempt but reused when the same attempt is retried, so a lost response never turns into a conflict.
 */
export async function saveDraft(
  c: AppClient,
  save: { id: string; op: string; expected: number; composition: Composition; meta: OutfitMeta },
): Promise<number> {
  const { data, error } = await c.rpc('save_draft', {
    p_outfit: save.id,
    p_op: save.op,
    p_expected: save.expected,
    p_doc: { composition: save.composition, meta: save.meta } as never,
  })
  if (error) throw toDataError(error)
  return data as number
}

/** Returns the new revision, or 0 when the outfit had no publication and was removed with its draft. */
export async function discardDraft(c: AppClient, id: string, expected: number): Promise<number> {
  const { data, error } = await c.rpc('discard_draft', { p_outfit: id, p_expected: expected })
  if (error) throw toDataError(error)
  return data as number
}

export async function deleteOutfit(c: AppClient, id: string, expected: number): Promise<void> {
  const { error } = await c.rpc('delete_outfit', { p_outfit: id, p_expected: expected })
  if (error) throw toDataError(error)
}

export interface GarmentRef {
  id: string
  name: string | null
  archived: boolean
  thumbKey: string | null
  mainKey: string | null
}
/** The garments an outfit uses, archived ones included. Garments that are not the caller's are simply absent. */
export async function garmentsFor(c: AppClient, ids: string[]): Promise<GarmentRef[]> {
  if (!ids.length) return []
  const { data, error } = await c.rpc('garments_for', { p_ids: ids })
  if (error) throw toDataError(error)
  return (
    (data ?? []) as unknown as {
      id: string
      name: string | null
      archived: boolean
      thumb_key: string | null
      main_key: string | null
    }[]
  ).map((r) => ({
    id: r.id,
    name: r.name,
    archived: r.archived,
    thumbKey: r.thumb_key,
    mainKey: r.main_key,
  }))
}

/** Swaps in the preview uploaded under `previewOp` (with `target: 'published'`) for the publication; nothing else changes. */
export async function refreshPreview(
  c: AppClient,
  id: string,
  previewOp: string,
  /** The `publishedAt` of the publication the preview was drawn from; a republication meanwhile makes the server refuse it. */
  publishedAt: string,
): Promise<void> {
  const { error } = await c.rpc('refresh_preview', {
    p_outfit: id,
    p_preview_op: previewOp,
    p_published_at: publishedAt,
  })
  if (error) throw toDataError(error)
}

/** Promotes the draft to the published version together with the preview uploaded under `previewOp`. Returns the new revision. */
export async function publishOutfit(
  c: AppClient,
  id: string,
  expected: number,
  previewOp: string,
): Promise<number> {
  const { data, error } = await c.rpc('publish_outfit', {
    p_outfit: id,
    p_expected: expected,
    p_preview_op: previewOp,
  })
  if (error) throw toDataError(error)
  return data as number
}

/**
 * Copies an outfit into a new private draft with a client-chosen id, so a retried request makes one copy. It starts from the
 * publication, else the draft. Archived garments are left out and counted; a copy with none left is refused (`no_active_garments`).
 */
export async function duplicateOutfit(
  c: AppClient,
  source: string,
  newId: string,
  op: string,
): Promise<{ revision: number; omitted: number }> {
  const { data, error } = await c.rpc('duplicate_outfit', { p_source: source, p_new: newId, p_op: op })
  if (error) throw toDataError(error)
  return data as unknown as { revision: number; omitted: number }
}
