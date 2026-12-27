import type { Catalog } from './match'
import type { ZipFile } from './export'
import type { Plan } from './plan'
import type { WorkerReply, WorkerRequest } from './worker'

export class ArchiveError extends Error {
  constructor(
    readonly code: string,
    readonly detail?: string,
  ) {
    super(code)
  }
}
export interface Archive {
  plan: Plan
  extract: (path: string) => Promise<Uint8Array>
  close: () => void
}

/** Opens a garment ZIP in a worker. The archive stays in the worker; `extract` hands over one image at a time. */
export function openArchive(file: File, catalog: Catalog): Promise<Archive> {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const send = (m: WorkerRequest) => w.postMessage(m)
  const waiting = new Map<number, { ok: (b: Uint8Array) => void; fail: (e: ArchiveError) => void }>()
  let next = 0
  return new Promise((resolve, reject) => {
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const m = e.data
      if (m.type === 'opened') {
        resolve({
          plan: m.plan,
          extract: (path) =>
            new Promise((ok, fail) => {
              const id = ++next
              waiting.set(id, { ok, fail })
              send({ type: 'extract', id, path })
            }),
          close: () => w.terminate(),
        })
      } else if (m.type === 'bytes') {
        waiting.get(m.id)?.ok(m.bytes)
        waiting.delete(m.id)
      } else if (m.type === 'zipped') {
        // only answers to a `zip` request, which never goes to an archive worker
      } else if (m.id === null) {
        w.terminate()
        reject(new ArchiveError(m.code, m.detail))
      } else {
        waiting.get(m.id)?.fail(new ArchiveError(m.code, m.detail))
        waiting.delete(m.id)
      }
    }
    w.onerror = () => {
      w.terminate()
      reject(new ArchiveError('unreadable'))
    }
    send({ type: 'open', file, catalog })
  })
}

/** Builds a ZIP off the main thread. One short-lived worker per call. */
export function zipInWorker(files: ZipFile[]): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      w.terminate()
      if (e.data.type === 'zipped') resolve(e.data.bytes)
      else reject(new ArchiveError(e.data.type === 'error' ? e.data.code : 'unreadable'))
    }
    w.onerror = () => {
      w.terminate()
      reject(new ArchiveError('unreadable'))
    }
    w.postMessage({ type: 'zip', id: 1, files } satisfies WorkerRequest)
  })
}
