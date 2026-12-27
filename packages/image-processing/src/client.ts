import type { Encoded } from './encode'
import type { Rgba } from './pixels'
import type { EditOps, Prepared, ProcessError } from './process'
import type { WorkerReply } from './worker'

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
