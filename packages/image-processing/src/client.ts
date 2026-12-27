import type { EditOps, Prepared, ProcessError } from './process'
import type { WorkerReply } from './worker'

export type Processed = { prepared: Prepared; opaque: boolean }

/** Runs decode, edits and WebP encoding off the main thread. One short-lived worker per call. */
export function processInWorker(file: File, ops: EditOps): Promise<Processed> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      w.terminate()
      if (e.data.ok) resolve({ prepared: e.data.prepared, opaque: e.data.opaque })
      else reject(Object.assign(new Error(e.data.code), { code: e.data.code as ProcessError }))
    }
    w.onerror = () => {
      w.terminate()
      reject(Object.assign(new Error('undecodable'), { code: 'undecodable' as ProcessError }))
    }
    w.postMessage({ file, ops })
  })
}
