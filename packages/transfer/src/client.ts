import type { Catalog } from './match'
import type { Backup } from './backup-schema'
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
      } else if (m.type === 'zipped' || m.type === 'backup-opened') {
        // answers to requests that never go to an archive worker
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

export interface BackupArchive {
  backup: Backup
  hash: string
  /** One asset's bytes, verified against the backup's SHA-256 inside the worker. */
  asset: (assetId: string) => Promise<Uint8Array>
  close: () => void
}

/** Opens a backup ZIP in a worker, validating the whole of it. The archive stays in the worker; assets are handed over one at a time. */
export function openBackupFile(file: File): Promise<BackupArchive> {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const waiting = new Map<number, { ok: (b: Uint8Array) => void; fail: (e: ArchiveError) => void }>()
  let next = 0
  return new Promise((resolve, reject) => {
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const m = e.data
      if (m.type === 'backup-opened') {
        resolve({
          backup: m.backup,
          hash: m.hash,
          asset: (assetId) =>
            new Promise((ok, fail) => {
              const id = ++next
              waiting.set(id, { ok, fail })
              w.postMessage({ type: 'asset', id, assetId } satisfies WorkerRequest)
            }),
          close: () => w.terminate(),
        })
      } else if (m.type === 'bytes') {
        waiting.get(m.id)?.ok(m.bytes)
        waiting.delete(m.id)
      } else if (m.type === 'error') {
        if (m.id === null) {
          w.terminate()
          reject(new ArchiveError(m.code, m.detail))
        } else {
          waiting.get(m.id)?.fail(new ArchiveError(m.code, m.detail))
          waiting.delete(m.id)
        }
      }
    }
    w.onerror = () => {
      w.terminate()
      reject(new ArchiveError('unreadable'))
    }
    w.postMessage({ type: 'open-backup', file } satisfies WorkerRequest)
  })
}
