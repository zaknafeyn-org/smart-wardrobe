import { make, type Rgba } from './pixels'

/** A square probability map from a segmentation model, stretched over the whole picture. 255 = garment. */
export type Mask = { size: number; data: Uint8Array }

/** Bilinear sample of a square map at normalised coordinates (0..1 across the picture). */
function sample(mask: Mask, u: number, v: number): number {
  const s = mask.size
  const x = Math.min(s - 1, Math.max(0, u * s - 0.5))
  const y = Math.min(s - 1, Math.max(0, v * s - 0.5))
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const x1 = Math.min(s - 1, x0 + 1)
  const y1 = Math.min(s - 1, y0 + 1)
  const fx = x - x0
  const fy = y - y0
  const d = mask.data
  return (
    (d[y0 * s + x0]! * (1 - fx) + d[y0 * s + x1]! * fx) * (1 - fy) +
    (d[y1 * s + x0]! * (1 - fx) + d[y1 * s + x1]! * fx) * fy
  )
}

/** The model's input: the picture flattened onto white and averaged down to size × size RGB. */
export function modelInput(img: Rgba, size: number): Uint8Array {
  const out = new Uint8Array(size * size * 3)
  const { width: w, height: h, data } = img
  for (let oy = 0; oy < size; oy++) {
    const y0 = Math.floor((oy * h) / size)
    const y1 = Math.max(y0 + 1, Math.floor(((oy + 1) * h) / size))
    for (let ox = 0; ox < size; ox++) {
      const x0 = Math.floor((ox * w) / size)
      const x1 = Math.max(x0 + 1, Math.floor(((ox + 1) * w) / size))
      let r = 0
      let g = 0
      let b = 0
      let n = 0
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4
          const a = data[i + 3]! / 255
          r += data[i]! * a + 255 * (1 - a)
          g += data[i + 1]! * a + 255 * (1 - a)
          b += data[i + 2]! * a + 255 * (1 - a)
          n++
        }
      const o = (oy * size + ox) * 3
      out[o] = Math.round(r / n)
      out[o + 1] = Math.round(g / n)
      out[o + 2] = Math.round(b / n)
    }
  }
  return out
}

const LOW = 0.4
const HIGH = 0.6
/** A hard-ish edge instead of the model's wide soft halo: below LOW is gone, above HIGH stays, a short ramp between. */
const edge = (p: number): number => {
  const t = Math.min(1, Math.max(0, (p / 255 - LOW) / (HIGH - LOW)))
  return t * t * (3 - 2 * t)
}

/** Multiplies the picture's alpha by the mask, stretched over the picture. Also returns the share made transparent. */
export function applyMask(img: Rgba, mask: Mask): { image: Rgba; removed: number } {
  const { width: w, height: h, data } = img
  const out = make(w, h)
  out.data.set(data)
  let gone = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const k = edge(sample(mask, (x + 0.5) / w, (y + 0.5) / h))
      out.data[i + 3] = Math.round(data[i + 3]! * k)
      if (k < 0.5) gone++
    }
  return { image: out, removed: gone / (w * h) }
}
