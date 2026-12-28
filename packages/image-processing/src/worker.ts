/// <reference lib="webworker" />
import { cutBackground, hasTransparentBackground, type Background } from './background'
import { decodeFile } from './decode'
import { modelInput } from './mask'
import { encodePreview, encodeWebp, LIMITS, type Encoded } from './encode'
import { fitWithin, type Rgba } from './pixels'
import { applyOps, ImageError, prepareFromPixels, sha256Hex, type EditOps, type Prepared } from './process'

/** A small live preview of one cut: what the slider shows while it moves. */
export type CutPreview = {
  background: Background
  tolerance: number | null
  auto: number | null
  /** A small WebP of the result, or null when there is nothing to show (already transparent, or not separable). */
  result: Uint8Array | null
}
const PREVIEW_SIDE = 512

export type WorkerRequest =
  | { file: File; ops: EditOps }
  | { preview: Rgba }
  | { modelInput: File; size: number }
  | { session: 'open'; file: File; ops: EditOps }
  | { session: 'cut'; id: number; tolerance?: number; enclosed?: boolean }
export type WorkerReply =
  | { ok: true; prepared: Prepared; opaque: boolean }
  | { ok: true; preview: { main: Encoded; thumb: Encoded } }
  | { ok: true; modelInput: Uint8Array }
  | { ok: true; session: 'opened'; original: Uint8Array | null; first: CutPreview }
  | { ok: true; session: 'cut'; id: number; cut: CutPreview }
  | { ok: false; code: string }

// A preview session keeps one decoded copy (at the stored size, after crop, turns and flip) so each slider move only
// re-runs the cut and encodes a small picture: no decode, hash or full encode per tick.
let work: Rgba | null = null
let transparent = false

async function cutPreview(tolerance?: number, enclosed?: boolean): Promise<CutPreview> {
  if (!work || transparent) return { background: 'transparent', tolerance: null, auto: null, result: null }
  const cut = cutBackground(work, { tolerance, enclosed })
  if (!cut.image) return { background: 'unavailable', tolerance: cut.tolerance, auto: cut.auto, result: null }
  const result = await encodeWebp(fitWithin(cut.image, PREVIEW_SIDE), 75)
  return { background: 'removed', tolerance: cut.tolerance, auto: cut.auto, result }
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  try {
    if ('session' in e.data) {
      const post = (m: WorkerReply) => (self as unknown as Worker).postMessage(m)
      if (e.data.session === 'open') {
        const { file, ops } = e.data
        const img = await decodeFile(file)
        const edited = applyOps(img, { ...ops, cutout: false, trim: false })
        transparent = hasTransparentBackground(edited)
        work = transparent ? null : fitWithin(edited, LIMITS.mainSide)
        const original = work ? await encodeWebp(fitWithin(work, LIMITS.thumbSide), 70) : null
        const first = await cutPreview(ops.tolerance, ops.enclosed)
        post({ ok: true, session: 'opened', original, first })
      } else {
        const cut = await cutPreview(e.data.tolerance, e.data.enclosed)
        post({ ok: true, session: 'cut', id: e.data.id, cut })
      }
      return
    }
    if ('modelInput' in e.data) {
      const img = await decodeFile(e.data.modelInput)
      ;(self as unknown as Worker).postMessage({
        ok: true,
        modelInput: modelInput(img, e.data.size),
      } satisfies WorkerReply)
      return
    }
    if ('preview' in e.data) {
      const preview = await encodePreview(e.data.preview)
      ;(self as unknown as Worker).postMessage({ ok: true, preview } satisfies WorkerReply)
      return
    }
    const { file, ops } = e.data
    const [img, hash] = await Promise.all([decodeFile(file), file.arrayBuffer().then(sha256Hex)])
    const prepared = await prepareFromPixels(img, ops, hash)
    ;(self as unknown as Worker).postMessage({
      ok: true,
      prepared,
      opaque: prepared.sourceOpaque,
    } satisfies WorkerReply)
  } catch (err) {
    ;(self as unknown as Worker).postMessage({
      ok: false,
      code: err instanceof ImageError ? err.code : 'undecodable',
    } satisfies WorkerReply)
  }
}
