/// <reference lib="webworker" />
import { decodeFile } from './decode'
import { ImageError, prepareFromPixels, sha256Hex, type EditOps, type Prepared } from './process'

export type WorkerRequest = { file: File; ops: EditOps }
export type WorkerReply = { ok: true; prepared: Prepared; opaque: boolean } | { ok: false; code: string }

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  try {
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
