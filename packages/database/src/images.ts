import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import type { AppClient } from './client'

/** Stable reasons the UI can translate. Server text is never shown. */
export type UploadFailureCode =
  | 'item_limit'
  | 'byte_limit'
  | 'global_limit'
  | 'rate_limited'
  | 'invalid_image'
  | 'invalid_category'
  | 'reservation_expired'
  | 'unauthenticated'
  | 'forbidden'
  | 'payload_too_large'
  | 'conflict'
  | 'operation_conflict'
  | 'not_found'
  | 'stale'
  | 'renderer_outdated'
  | 'network'
  | 'upload_failed'

const KNOWN: readonly UploadFailureCode[] = [
  'item_limit',
  'byte_limit',
  'global_limit',
  'rate_limited',
  'invalid_image',
  'invalid_category',
  'reservation_expired',
  'unauthenticated',
  'forbidden',
  'payload_too_large',
  'conflict',
  'operation_conflict',
  'not_found',
  'stale',
  'renderer_outdated',
]

export class UploadFailure extends Error {
  constructor(readonly code: UploadFailureCode) {
    super(code)
  }
}

export type UploadPayload = {
  operationKey: string
  main: Uint8Array
  thumb: Uint8Array
  sourceHash: string
  categoryId: string
  subcategoryId: string | null
  name: string | null
}

const blob = (b: Uint8Array) => new Blob([b as Uint8Array<ArrayBuffer>], { type: 'image/webp' })

/** Sends the already-optimized WebP pair to the upload handler. Reuse `operationKey` only for the identical payload. */
export async function uploadItemImage(
  client: AppClient,
  p: UploadPayload,
): Promise<{ itemId: string; assetId: string }> {
  return send(client, p, null)
}

/** Replaces the image of an existing item; the item keeps its id. Same retry rules as an upload. */
export async function replaceItemImage(
  client: AppClient,
  itemId: string,
  p: Omit<UploadPayload, 'categoryId' | 'subcategoryId' | 'name'>,
): Promise<{ itemId: string; assetId: string }> {
  return send(client, { ...p, categoryId: '', subcategoryId: null, name: null }, itemId)
}

/**
 * Uploads the preview image pair of an outfit's draft at a given draft revision. The server records which garment images it
 * was rendered from, so publication can refuse a preview that is no longer true. Costs bytes, never an item slot.
 */
export async function uploadOutfitPreview(
  client: AppClient,
  p: {
    operationKey: string
    outfitId: string
    revision: number
    /** Version of the renderer that drew the preview; the server refuses versions it no longer accepts. */
    renderer: number
    /** 'published' prepares a replacement for the publication's own preview instead of a draft's. */
    target?: 'draft' | 'published'
    main: Uint8Array
    thumb: Uint8Array
  },
): Promise<{ assetId: string }> {
  const out = await send(
    client,
    {
      operationKey: p.operationKey,
      main: p.main,
      thumb: p.thumb,
      sourceHash: '',
      categoryId: '',
      subcategoryId: null,
      name: null,
    },
    null,
    { outfitId: p.outfitId, revision: p.revision, renderer: p.renderer, target: p.target ?? 'draft' },
  )
  return { assetId: out.assetId }
}

async function send(
  client: AppClient,
  p: UploadPayload,
  replaceItemId: string | null,
  preview: {
    outfitId: string
    revision: number
    renderer: number
    target: 'draft' | 'published'
  } | null = null,
): Promise<{ itemId: string; assetId: string }> {
  const form = new FormData()
  form.set('main', blob(p.main), 'main.webp')
  form.set('thumb', blob(p.thumb), 'thumb.webp')
  form.set('operation_key', p.operationKey)
  form.set('source_hash', p.sourceHash)
  if (preview) {
    form.set('outfit_id', preview.outfitId)
    form.set('outfit_revision', String(preview.revision))
    form.set('preview_renderer', String(preview.renderer))
    form.set('preview_target', preview.target)
  } else if (replaceItemId) form.set('item_id', replaceItemId)
  else form.set('category_id', p.categoryId)
  if (p.subcategoryId) form.set('subcategory_id', p.subcategoryId)
  if (p.name) form.set('name', p.name)
  const { data, error } = await client.functions.invoke('upload-image', { body: form })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = (await (error.context as Response).json().catch(() => null)) as { error?: string } | null
      throw new UploadFailure(KNOWN.find((c) => c === body?.error) ?? 'upload_failed')
    }
    throw new UploadFailure(error instanceof FunctionsFetchError ? 'network' : 'upload_failed')
  }
  const out = data as { itemId?: string | null; assetId?: string } | null
  if (!out?.assetId || (!out.itemId && !preview)) throw new UploadFailure('upload_failed')
  return { itemId: out.itemId ?? '', assetId: out.assetId }
}

/** How many of the owner's own images came from the same source file (exact duplicate hint). */
export async function countAssetsWithSourceHash(client: AppClient, sourceHash: string): Promise<number> {
  const { count, error } = await client
    .from('image_assets')
    .select('id', { count: 'exact', head: true })
    .eq('source_hash', sourceHash)
    .eq('state', 'active')
  if (error) throw new UploadFailure('upload_failed')
  return count ?? 0
}

/** Reads the owner's stored thumbnail through the private bucket policy. */
export async function downloadThumbnail(client: AppClient, assetId: string): Promise<Blob> {
  const { data: asset, error } = await client
    .from('image_assets')
    .select('thumb_key')
    .eq('id', assetId)
    .single()
  if (error || !asset) throw new UploadFailure('upload_failed')
  const { data, error: dl } = await client.storage.from('wardrobe').download(asset.thumb_key)
  if (dl || !data) throw new UploadFailure('upload_failed')
  return data
}

/** Reads one stored object (a thumbnail or main image) through the owner's private bucket policy. Keys are immutable, so callers may cache by key. */
export async function downloadObject(client: AppClient, key: string): Promise<Blob> {
  const { data, error } = await client.storage.from('wardrobe').download(key)
  if (error || !data) throw new UploadFailure('upload_failed')
  return data
}
