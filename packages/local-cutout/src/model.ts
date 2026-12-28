/** The one model this experiment may load: U²-Netp (Apache-2.0 code, 4.6 MB), served from our own origin and pinned by digest. */
export const MODEL = {
  url: '/models/u2netp.onnx',
  sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
  /** The network takes a square RGB picture of this many pixels per side. */
  size: 320,
  mean: [0.485, 0.456, 0.406] as const,
  std: [0.229, 0.224, 0.225] as const,
}

export type LocalCutoutError = 'model_unavailable' | 'model_mismatch' | 'failed' | 'cancelled'

export const hex = (b: ArrayBuffer): string =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

/** The network input: channels first, scaled by the picture's maximum, then normalised (as the reference code does). */
export function toTensorData(rgb: Uint8Array, size: number): Float32Array {
  const n = size * size
  let max = 1
  for (let i = 0; i < rgb.length; i++) if (rgb[i]! > max) max = rgb[i]!
  const out = new Float32Array(3 * n)
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) out[c * n + i] = (rgb[i * 3 + c]! / max - MODEL.mean[c]!) / MODEL.std[c]!
  return out
}

/** Rescales the network output to 0..255 (it is a probability map of unknown range). */
export function toMask(output: Float32Array): Uint8Array {
  let lo = Infinity
  let hi = -Infinity
  for (const v of output) {
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  const span = hi - lo || 1
  const out = new Uint8Array(output.length)
  for (let i = 0; i < output.length; i++) out[i] = Math.round(((output[i]! - lo) / span) * 255)
  return out
}
