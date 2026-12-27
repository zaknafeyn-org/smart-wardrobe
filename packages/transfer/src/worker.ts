/// <reference lib="webworker" />
import { TransferError } from './csv'
import type { Catalog } from './match'
import { buildZip, type ZipFile } from './export'
import { extractImage, planImport, type OpenedZip, type Plan } from './plan'
import { extractAsset, openBackup } from './restore'
import type { Backup } from './backup-schema'
import type { ZipEntry } from './zip'

export type WorkerRequest =
  | { type: 'open'; file: File; catalog: Catalog }
  | { type: 'extract'; id: number; path: string }
  | { type: 'zip'; id: number; files: ZipFile[] }
  | { type: 'open-backup'; file: File }
  | { type: 'asset'; id: number; assetId: string }
export type WorkerReply =
  | { type: 'zipped'; id: number; bytes: Uint8Array }
  | { type: 'opened'; plan: Plan }
  | { type: 'backup-opened'; backup: Backup; hash: string }
  | { type: 'bytes'; id: number; bytes: Uint8Array }
  | { type: 'error'; id: number | null; code: string; detail?: string }

let zip: Uint8Array | null = null
let opened: OpenedZip | null = null
let backup: { backup: Backup; entries: ZipEntry[] } | null = null
const entries = (): ZipEntry[] => opened?.entries ?? []
const post = (m: WorkerReply, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(m, transfer)

/** Holds the archive for the session so a row can be extracted when its turn comes, without re-reading the file. */
self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const m = e.data
  try {
    if (m.type === 'open') {
      zip = new Uint8Array(await m.file.arrayBuffer())
      opened = await planImport(zip, m.catalog)
      post({ type: 'opened', plan: opened.plan })
    } else if (m.type === 'open-backup') {
      zip = new Uint8Array(await m.file.arrayBuffer())
      const b = await openBackup(zip)
      backup = { backup: b.backup, entries: b.entries }
      post({ type: 'backup-opened', backup: b.backup, hash: b.hash })
    } else if (m.type === 'asset') {
      const a = backup?.backup.assets.find((x) => x.id === m.assetId)
      if (!zip || !backup || !a) throw new TransferError('not_open')
      const bytes = await extractAsset(zip, backup.entries, a)
      post({ type: 'bytes', id: m.id, bytes }, [bytes.buffer])
    } else if (m.type === 'zip') {
      const bytes = buildZip(m.files)
      post({ type: 'zipped', id: m.id, bytes }, [bytes.buffer])
    } else {
      if (!zip) throw new TransferError('not_open')
      const bytes = extractImage(zip, entries(), m.path)
      post({ type: 'bytes', id: m.id, bytes }, [bytes.buffer])
    }
  } catch (err) {
    post({
      type: 'error',
      id: m.type === 'open' || m.type === 'open-backup' ? null : m.id,
      code: err instanceof TransferError ? err.code : 'unreadable',
      detail: err instanceof TransferError ? err.detail : undefined,
    })
  }
}
