import encode from '@jsquash/webp/encode'
import { fitWithin, type Rgba } from './pixels'

export const LIMITS = {
  sourceBytes: 20 * 1024 * 1024,
  mainBytes: 500 * 1024,
  thumbBytes: 100 * 1024,
  mainSide: 1536,
  thumbSide: 384,
  previewSide: 768,
}

export type Encoded = { bytes: Uint8Array; width: number; height: number }

/** libwebp compiled to WASM. Safari's canvas silently writes PNG for image/webp, so canvas encoding is never used. */
export async function encodeWebp(img: Rgba, quality: number): Promise<Uint8Array> {
  const out = await encode(
    { data: img.data, width: img.width, height: img.height, colorSpace: 'srgb' } as ImageData,
    { quality },
  )
  return new Uint8Array(out)
}

/** Largest quality (then largest size) whose output stays under `maxBytes`. */
async function encodeUnder(img: Rgba, maxBytes: number, qualities: number[]): Promise<Encoded> {
  let cur = img
  for (let shrink = 0; shrink < 8; shrink++) {
    for (const q of qualities) {
      const bytes = await encodeWebp(cur, q)
      if (bytes.length <= maxBytes) return { bytes, width: cur.width, height: cur.height }
    }
    cur = fitWithin(cur, Math.floor(Math.max(cur.width, cur.height) * 0.85))
  }
  throw new Error('too_complex')
}

export async function encodeVariants(img: Rgba): Promise<{ main: Encoded; thumb: Encoded }> {
  const main = await encodeUnder(fitWithin(img, LIMITS.mainSide), LIMITS.mainBytes, [85, 75, 65, 55, 45, 35])
  const thumb = await encodeUnder(fitWithin(img, LIMITS.thumbSide), LIMITS.thumbBytes, [75, 60, 45])
  return { main, thumb }
}

/** An outfit preview: a 768 px picture and a grid thumbnail, under the same byte budgets as garment images. */
export async function encodePreview(img: Rgba): Promise<{ main: Encoded; thumb: Encoded }> {
  const main = await encodeUnder(
    fitWithin(img, LIMITS.previewSide),
    LIMITS.mainBytes,
    [85, 75, 65, 55, 45, 35],
  )
  const thumb = await encodeUnder(fitWithin(img, LIMITS.thumbSide), LIMITS.thumbBytes, [75, 60, 45])
  return { main, thumb }
}
