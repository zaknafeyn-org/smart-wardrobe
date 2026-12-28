import { MODEL, type LocalCutoutError } from './model'
import type { Reply } from './worker'

export class LocalCutoutFailure extends Error {
  constructor(readonly code: LocalCutoutError) {
    super(code)
  }
}
export type LocalCutout = {
  /** `rgb` is MODEL.size × MODEL.size × 3. Resolves with a MODEL.size² mask (0..255, 255 = garment). */
  segment(rgb: Uint8Array): Promise<Uint8Array>
  /** Stops any work and releases the model. Pending calls reject with 'cancelled'. */
  close(): void
}

/** Starts the isolated worker, downloads the model from our own origin and verifies it. Nothing leaves the device. */
export function openLocalCutout(): Promise<LocalCutout> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const pending = new Map<number, { ok: (m: Uint8Array) => void; no: (e: LocalCutoutFailure) => void }>()
    let next = 0
    let closed = false
    const close = () => {
      if (closed) return
      closed = true
      w.terminate()
      pending.forEach((p) => p.no(new LocalCutoutFailure('cancelled')))
      pending.clear()
      reject(new LocalCutoutFailure('cancelled')) // no-op once settled
    }
    w.onmessage = (e: MessageEvent<Reply>) => {
      const m = e.data
      if ('ready' in m) {
        resolve({
          close,
          segment: (rgb) =>
            new Promise((ok, no) => {
              if (closed) return no(new LocalCutoutFailure('cancelled'))
              if (rgb.length !== MODEL.size * MODEL.size * 3) return no(new LocalCutoutFailure('failed'))
              const id = ++next
              pending.set(id, { ok, no })
              w.postMessage({ run: true, id, rgb })
            }),
        })
      } else if ('done' in m) {
        pending.get(m.id)?.ok(m.mask)
        pending.delete(m.id)
      } else if (m.id === undefined) {
        closed = true
        w.terminate()
        reject(new LocalCutoutFailure(m.error))
      } else {
        pending.get(m.id)?.no(new LocalCutoutFailure(m.error))
        pending.delete(m.id)
      }
    }
    w.onerror = () => {
      closed = true
      w.terminate()
      reject(new LocalCutoutFailure('failed'))
    }
    w.postMessage({ init: true })
  })
}
