// Upload orchestration with injected storage and database clients, so tests can crash it at every step.
// Order (SECURITY.md): validate bytes -> reserve -> write immutable keys -> verify stored sizes -> finalize.
import { parseWebp, UploadError } from './webp.ts'

export { UploadError }

export const LIMITS = {
  mainBytes: 512_000,
  thumbBytes: 102_400,
  mainSide: 1536,
  thumbSide: 384,
  bodyBytes: 640_000,
  previewSide: 768,
}

export type Reservation = {
  id: string
  state: 'reserved' | 'committed' | 'cleaning' | 'released'
  main_key: string
  thumb_key: string
  main_bytes: number
  thumb_bytes: number
  expires_at: string
}
export type FinalizeArgs = {
  uid: string
  opKey: string
  mainBytes: number
  thumbBytes: number
  width: number
  height: number
  thumbWidth: number
  thumbHeight: number
  hasAlpha: boolean
  sourceHash: string
  encodedHash: string
  category: string
  subcategory: string | null
  name: string | null
}
export type FinalizeResult = { item_id?: string; asset_id: string; replayed: boolean }
export interface UploadDb {
  reserve(uid: string, opKey: string, mainBytes: number, thumbBytes: number): Promise<Reservation>
  finalize(args: FinalizeArgs): Promise<FinalizeResult>
  /** Replacement of an existing item's image: same discipline, no new item. */
  reserveReplacement(
    uid: string,
    opKey: string,
    itemId: string,
    mainBytes: number,
    thumbBytes: number,
  ): Promise<Reservation>
  finalizeReplacement(args: Omit<FinalizeArgs, 'category' | 'subcategory' | 'name'>): Promise<FinalizeResult>
  /** A preview of an outfit's draft: bytes only, no item slot. Bound to the draft revision it was prepared for. */
  reservePreview(
    uid: string,
    opKey: string,
    outfitId: string,
    revision: number,
    renderer: number,
    mainBytes: number,
    thumbBytes: number,
    /** 'published' prepares a replacement preview for the publication (bound to its current garment images, not to a draft revision). */
    target: 'draft' | 'published',
  ): Promise<Reservation>
  finalizePreview(
    args: Omit<FinalizeArgs, 'category' | 'subcategory' | 'name' | 'sourceHash'>,
  ): Promise<FinalizeResult>
}
export interface ObjectStore {
  /** Size in bytes, or null when the object does not exist. */
  size(key: string): Promise<number | null>
  /** Writes without upsert. */
  put(key: string, bytes: Uint8Array): Promise<void>
  remove(keys: string[]): Promise<void>
}
export type UploadRequest = {
  uid: string
  opKey: string
  main: Uint8Array
  thumb: Uint8Array
  sourceHash: string
  category: string
  subcategory: string | null
  name: string | null
  /** When set, the item's image is replaced and the category fields are ignored. */
  replaceItemId?: string | null
  /** When set, the files are the preview of this outfit's draft at this revision and the item fields are ignored. */
  preview?: { outfitId: string; revision: number; renderer: number; target?: 'draft' | 'published' } | null
}

const HEX64 = /^[0-9a-f]{64}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Stable database error code -> HTTP status. */
export const statusFor = (code: string) =>
  ({
    forbidden: 403,
    item_limit: 409,
    byte_limit: 409,
    global_limit: 503,
    rate_limited: 429,
    reservation_expired: 410,
    invalid_image: 422,
    invalid_request: 400,
    not_found: 404,
    conflict: 409,
    operation_conflict: 409,
    size_mismatch: 409,
    stale: 409,
    renderer_outdated: 409,
  })[code] ?? 500

async function stage(store: ObjectStore, key: string, bytes: Uint8Array) {
  const existing = await store.size(key)
  if (existing === bytes.length) return // a retry after a partial write finds the object already in place
  if (existing !== null) throw new UploadError('storage_conflict', 409) // immutable keys: never overwrite
  await store.put(key, bytes)
}

export async function uploadImage(
  deps: { db: UploadDb; store: ObjectStore; sha256Hex: (b: Uint8Array) => Promise<string> },
  req: UploadRequest,
) {
  const pv = req.preview ?? null
  if (
    !UUID.test(req.opKey) ||
    (pv
      ? !UUID.test(pv.outfitId) ||
        !Number.isInteger(pv.revision) ||
        pv.revision < 1 ||
        !Number.isInteger(pv.renderer) ||
        pv.renderer < 1 ||
        (pv.target !== undefined && pv.target !== 'draft' && pv.target !== 'published')
      : !HEX64.test(req.sourceHash) ||
        (req.replaceItemId
          ? !UUID.test(req.replaceItemId)
          : !UUID.test(req.category) || (req.subcategory !== null && !UUID.test(req.subcategory))))
  )
    throw new UploadError('invalid_request')
  if (req.main.length > LIMITS.mainBytes || req.thumb.length > LIMITS.thumbBytes)
    throw new UploadError('invalid_image', 422)
  const main = parseWebp(req.main)
  const thumb = parseWebp(req.thumb)
  if (pv && Math.max(main.width, main.height) > LIMITS.previewSide)
    throw new UploadError('invalid_image', 422)
  if (
    Math.max(main.width, main.height) > LIMITS.mainSide ||
    Math.max(thumb.width, thumb.height) > LIMITS.thumbSide
  )
    throw new UploadError('invalid_image', 422)

  const res = pv
    ? await deps.db.reservePreview(
        req.uid,
        req.opKey,
        pv.outfitId,
        pv.revision,
        pv.renderer,
        req.main.length,
        req.thumb.length,
        pv.target ?? 'draft',
      )
    : req.replaceItemId
      ? await deps.db.reserveReplacement(
          req.uid,
          req.opKey,
          req.replaceItemId,
          req.main.length,
          req.thumb.length,
        )
      : await deps.db.reserve(req.uid, req.opKey, req.main.length, req.thumb.length)
  if (res.state === 'reserved' && new Date(res.expires_at).getTime() > Date.now()) {
    // The same operation key with a different payload must not stage anything: objects are immutable.
    if (res.main_bytes !== req.main.length || res.thumb_bytes !== req.thumb.length)
      throw new UploadError('operation_conflict', 409)
    await stage(deps.store, res.main_key, req.main)
    await stage(deps.store, res.thumb_key, req.thumb)
    // The Storage API is the source of truth for what is actually stored.
    if (
      (await deps.store.size(res.main_key)) !== req.main.length ||
      (await deps.store.size(res.thumb_key)) !== req.thumb.length
    )
      throw new UploadError('storage_verify_failed', 502)
  } else if (res.state !== 'committed') {
    throw new UploadError('reservation_expired', 410) // the client must start over with a new operation key
  }
  const common = {
    uid: req.uid,
    opKey: req.opKey,
    mainBytes: req.main.length,
    thumbBytes: req.thumb.length,
    width: main.width,
    height: main.height,
    thumbWidth: thumb.width,
    thumbHeight: thumb.height,
    hasAlpha: main.hasAlpha,
    sourceHash: req.sourceHash,
    encodedHash: await deps.sha256Hex(req.main),
  }
  if (pv) return deps.db.finalizePreview(common)
  if (req.replaceItemId) return deps.db.finalizeReplacement(common)
  return deps.db.finalize({ ...common, category: req.category, subcategory: req.subcategory, name: req.name })
}

export interface CleanupDb {
  claim(limit: number): Promise<Reservation[]>
  release(id: string): Promise<void>
}

/** Deletes staged objects of abandoned reservations, confirms they are gone, and only then frees capacity. */
export async function cleanupExpired(deps: { db: CleanupDb; store: ObjectStore }, limit = 20) {
  const out = { claimed: 0, released: 0, failed: 0 }
  for (const r of await deps.db.claim(limit)) {
    out.claimed++
    try {
      await deps.store.remove([r.main_key, r.thumb_key])
      if ((await deps.store.size(r.main_key)) !== null || (await deps.store.size(r.thumb_key)) !== null)
        throw new Error('still present')
      await deps.db.release(r.id)
      out.released++
    } catch {
      out.failed++ // stays 'cleaning'; the lease expires and the next run retries. Capacity remains charged.
    }
  }
  return out
}

export type PendingAsset = { id: string; main_key: string; thumb_key: string }
export interface AssetCleanupDb {
  claim(limit: number): Promise<PendingAsset[]>
  release(id: string): Promise<void>
}
/**
 * Deletes the objects of replaced images. Global capacity is released only after the Storage API confirms both are gone;
 * a failure leaves the asset leased and charged, and the next run retries.
 */
export async function cleanupAssets(deps: { db: AssetCleanupDb; store: ObjectStore }, limit = 20) {
  const out = { claimed: 0, released: 0, failed: 0 }
  for (const a of await deps.db.claim(limit)) {
    out.claimed++
    try {
      await deps.store.remove([a.main_key, a.thumb_key])
      if ((await deps.store.size(a.main_key)) !== null || (await deps.store.size(a.thumb_key)) !== null)
        throw new Error('still present')
      await deps.db.release(a.id)
      out.released++
    } catch {
      out.failed++
    }
  }
  return out
}
