/// <reference lib="webworker" />
// Everything that touches onnxruntime lives in this worker: it is never in the main bundle or the upload worker.
import * as ort from 'onnxruntime-web/wasm'
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { hex, MODEL, toMask, toTensorData, type LocalCutoutError } from './model'

export type Request = { init: true } | { run: true; id: number; rgb: Uint8Array }
export type Reply =
  { ready: true } | { done: true; id: number; mask: Uint8Array } | { error: LocalCutoutError; id?: number }

let session: ort.InferenceSession | undefined
const post = (m: Reply) => (self as unknown as Worker).postMessage(m)

async function init(): Promise<void> {
  // No SharedArrayBuffer without cross-origin isolation (which would break storage images), so one thread.
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
  ort.env.wasm.wasmPaths = { mjs: mjsUrl, wasm: wasmUrl }
  const res = await fetch(MODEL.url, { cache: 'force-cache' }).catch(() => null)
  if (!res || !res.ok || (res.headers.get('content-type') ?? '').includes('text/html'))
    return post({ error: 'model_unavailable' })
  const bytes = await res.arrayBuffer()
  const digest = hex(await crypto.subtle.digest('SHA-256', bytes))
  if (digest !== MODEL.sha256) return post({ error: 'model_mismatch' }) // never run bytes we did not pin
  session = await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'] })
  post({ ready: true })
}

self.onmessage = async (e: MessageEvent<Request>) => {
  try {
    if ('init' in e.data) return await init()
    if (!session) return post({ error: 'failed', id: e.data.id })
    const input = new ort.Tensor('float32', toTensorData(e.data.rgb, MODEL.size), [
      1,
      3,
      MODEL.size,
      MODEL.size,
    ])
    const out = await session.run({ [session.inputNames[0]!]: input })
    post({ done: true, id: e.data.id, mask: toMask(out[session.outputNames[0]!]!.data as Float32Array) })
  } catch {
    post({ error: 'failed', ...('id' in e.data ? { id: e.data.id } : {}) })
  }
}
