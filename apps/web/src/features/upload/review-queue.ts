import type { UploadError } from './use-upload'

/** Pure state helpers of the multi-file review. The hook orchestrates; nothing here touches the network or the DOM. */
export type RowStatus = 'processing' | 'ready' | 'uploading' | 'paused' | 'done' | 'failed'
export type Duplicate = 'none' | 'existing' | 'batch'
export interface Row {
  id: string
  fileName: string
  status: RowStatus
  error: UploadError | null
  sourceHash: string | null
  duplicate: Duplicate
  skip: boolean
  /** Empty means "use the batch default". */
  categoryId: string
  subcategoryId: string
  name: string
  brand: string
  tagIds: string[]
  opKey: string
  attempts: number
  metadataFailed: boolean
  previewUrl: string | null
  /** What happened to the photo's background (null until processed) and the photo as chosen, for undo. */
  background: 'transparent' | 'removed' | 'unavailable' | 'present' | null
  originalUrl: string | null
  /** The tolerance of the cut picture and the automatic one, for the row's slider; null without a cut. */
  tolerance: number | null
  auto: number | null
  enclosed: boolean
}
export interface Defaults {
  categoryId: string
  subcategoryId: string
}

export const MAX_FILES = 60
/** Seconds to wait after the nth consecutive `rate_limited` answer for one row. */
export const PAUSES = [15, 30, 60, 60, 60] as const
export const pauseSeconds = (attempt: number): number =>
  PAUSES[Math.min(attempt, PAUSES.length - 1)] as number
export const exhausted = (attempt: number): boolean => attempt >= PAUSES.length

export const newRow = (id: string, fileName: string): Row => ({
  id,
  fileName,
  status: 'processing',
  error: null,
  sourceHash: null,
  duplicate: 'none',
  skip: false,
  categoryId: '',
  subcategoryId: '',
  name: '',
  brand: '',
  tagIds: [],
  opKey: '',
  attempts: 0,
  metadataFailed: false,
  previewUrl: null,
  background: null,
  originalUrl: null,
  tolerance: null,
  auto: null,
  enclosed: false,
})

/** How many more files fit in the batch. */
export const room = (rows: readonly Row[]): number => Math.max(0, MAX_FILES - rows.length)

/** An exact duplicate is a source hash the owner already has, or one that appears earlier in this batch. Flagged, never skipped automatically. */
export function markDuplicates(rows: readonly Row[], existing: Readonly<Record<string, number>>): Row[] {
  const seen = new Set<string>()
  return rows.map((r) => {
    let duplicate: Duplicate = 'none'
    if (r.sourceHash) {
      if ((existing[r.sourceHash] ?? 0) > 0) duplicate = 'existing'
      else if (seen.has(r.sourceHash)) duplicate = 'batch'
      seen.add(r.sourceHash)
    }
    return r.duplicate === duplicate ? r : { ...r, duplicate }
  })
}

export const effective = (r: Row, d: Defaults) => ({
  categoryId: r.categoryId || d.categoryId,
  // a child only makes sense with the category it was chosen under
  subcategoryId: r.categoryId ? r.subcategoryId : r.subcategoryId || d.subcategoryId,
})
export const isUploadable = (r: Row, d: Defaults): boolean =>
  r.status === 'ready' && !r.skip && !!effective(r, d).categoryId
export const nextToUpload = (rows: readonly Row[], d: Defaults): Row | undefined =>
  rows.find((r) => isUploadable(r, d))

/** Rows that block starting: ready, not skipped, but no category chosen anywhere. */
export const needsCategory = (rows: readonly Row[], d: Defaults): Row[] =>
  rows.filter((r) => r.status === 'ready' && !r.skip && !effective(r, d).categoryId)

/** A reached limit would fail every remaining file the same way, so the run stops. */
export const stopsBatch = (code: UploadError | null): boolean =>
  code === 'item_limit' || code === 'byte_limit' || code === 'global_limit'

export function summarize(rows: readonly Row[]) {
  const c = { done: 0, failed: 0, skipped: 0, waiting: 0, paused: 0, processing: 0, uploading: 0 }
  for (const r of rows) {
    if (r.skip && r.status !== 'done') c.skipped++
    else if (r.status === 'done') c.done++
    else if (r.status === 'failed') c.failed++
    else if (r.status === 'paused') c.paused++
    else if (r.status === 'processing') c.processing++
    else if (r.status === 'uploading') c.uploading++
    else c.waiting++
  }
  return c
}
export const update = (rows: readonly Row[], id: string, patch: Partial<Row>): Row[] =>
  rows.map((r) => (r.id === id ? { ...r, ...patch } : r))
/** Failed rows go back to ready (same operation key, so a repeat of a request that did reach the server cannot duplicate). */
export const retryFailed = (rows: readonly Row[]): Row[] =>
  rows.map((r) => (r.status === 'failed' ? { ...r, status: 'ready', error: null, attempts: 0 } : r))
