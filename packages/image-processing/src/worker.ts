/// <reference lib="webworker" />
import { decodeFile } from './decode'
import { encodePreview, type Encoded } from './encode'
import type { Rgba } from './pixels'
import { ImageError, prepareFromPixels, sha256Hex, type EditOps, type Prepared } from './process'

export type WorkerRequest = { file: File; ops: EditOps } | { preview: Rgba }
export type WorkerReply =
  | { ok: true; prepared: Prepared; opaque: boolean }
  | { ok: true; preview: { main: Encoded; thumb: Encoded } }
  | { ok: false; code: string }

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  try {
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
