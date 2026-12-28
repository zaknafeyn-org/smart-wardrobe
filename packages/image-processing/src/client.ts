import type { Encoded } from './encode'
import type { Rgba } from './pixels'
import type { EditOps, Prepared, ProcessError } from './process'
import type { CutPreview, WorkerReply } from './worker'

export type Processed = { prepared: Prepared; opaque: boolean }

/** Runs decode, edits and WebP encoding off the main thread. One short-lived worker per call. */
export function processInWorker(file: File, ops: EditOps): Promise<Processed> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      w.terminate()
      if (e.data.ok && 'prepared' in e.data) resolve({ prepared: e.data.prepared, opaque: e.data.opaque })
      else if (!e.data.ok)
        reject(Object.assign(new Error(e.data.code), { code: e.data.code as ProcessError }))
    }
    w.onerror = () => {
      w.terminate()
      reject(Object.assign(new Error('undecodable'), { code: 'undecodable' as ProcessError }))
    }
    w.postMessage({ file, ops })
  })
}

/** The decoded (upright) photo averaged down to size × size RGB, for an on-device segmentation model. */
export function modelInputInWorker(file: File, size: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      w.terminate()
      if (e.data.ok && 'modelInput' in e.data) resolve(e.data.modelInput)
      else reject(Object.assign(new Error('undecodable'), { code: 'undecodable' as ProcessError }))
    }
    w.onerror = () => {
      w.terminate()
      reject(Object.assign(new Error('undecodable'), { code: 'undecodable' as ProcessError }))
    }
    w.postMessage({ modelInput: file, size })
  })
}

/** Encodes a rendered outfit into the preview pair off the main thread. */
export function previewInWorker(img: Rgba): Promise<{ main: Encoded; thumb: Encoded }> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      w.terminate()
      if (e.data.ok && 'preview' in e.data) resolve(e.data.preview)
      else reject(new Error('preview_failed'))
    }
    w.onerror = () => {
      w.terminate()
      reject(new Error('preview_failed'))
    }
    w.postMessage({ preview: img })
  })
}

export type CutoutSession = {
  /** The photo as it is (small WebP; null when already transparent) and the first cut with the starting values. */
  original: Uint8Array | null
  first: CutPreview
  /** Re-cuts with new values. Resolves null when a newer call superseded this one, so only the latest position wins. */
  cut(p: { tolerance?: number; enclosed?: boolean }): Promise<CutPreview | null>
  /** Releases the worker and the kept copy. */
  close(): void
}

/** A long-lived worker holding one decoded copy of the photo, for a live preview while a slider moves. */
export function openCutoutSession(file: File, ops: EditOps): Promise<CutoutSession> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const pending = new Map<number, (c: CutPreview | null) => void>()
    let latest = 0
    let closed = false
    const close = () => {
      if (closed) return
      closed = true
      w.terminate()
      pending.forEach((r) => r(null))
      pending.clear()
    }
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const m = e.data
      if (!m.ok) {
        close()
        reject(Object.assign(new Error(m.code), { code: m.code as ProcessError }))
      } else if ('session' in m && m.session === 'opened') {
        resolve({
          original: m.original,
          first: m.first,
          close,
          cut: (p) =>
            new Promise((res) => {
              if (closed) return res(null)
              const id = ++latest
              pending.forEach((r, k) => (r(null), pending.delete(k))) // older answers no longer matter
              pending.set(id, res)
              w.postMessage({ session: 'cut', id, ...p })
            }),
        })
      } else if ('session' in m && m.session === 'cut') {
        const r = pending.get(m.id)
        pending.delete(m.id)
        r?.(m.cut)
      }
    }
    w.onerror = () => {
      close()
      reject(Object.assign(new Error('undecodable'), { code: 'undecodable' as ProcessError }))
    }
    w.postMessage({ session: 'open', file, ops })
  })
}
