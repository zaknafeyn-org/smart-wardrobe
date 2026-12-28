import { make, type Rgba } from './pixels'

// Pure pixel operations (no DOM) for plain-background removal. Everything here works on decoded RGBA.

/** Share of border pixels that must be nearly transparent for the image to count as already transparent. */
export const TRANSPARENT_BORDER = 0.9
/** Share of border pixels that must be close to one colour for the background to count as uniform. */
const UNIFORM_BORDER = 0.85
/** Bounds of the per-channel difference from the background colour that still counts as background. A clean wall gets the
 * tight bound (so a pale garment survives), a noisy one (JPEG) is allowed up to the loose bound. */
const MIN_TOLERANCE = 6
const MAX_TOLERANCE = 24
/** Removing less than this share of the image, or more than the upper bound, is treated as a failed separation. */
const MIN_REMOVED = 0.01
const MAX_REMOVED = 0.99

export type Background = 'transparent' | 'removed' | 'unavailable' | 'present'

function borderIndexes(w: number, h: number): number[] {
  const out: number[] = []
  for (let x = 0; x < w; x++) out.push(x, (h - 1) * w + x)
  for (let y = 1; y < h - 1; y++) out.push(y * w, y * w + w - 1)
  return out
}

/** True when the image's border is mostly transparent: its background is already gone. */
export function hasTransparentBackground(img: Rgba): boolean {
  const b = borderIndexes(img.width, img.height)
  let clear = 0
  for (const i of b) if (img.data[i * 4 + 3]! < 16) clear++
  return clear / b.length >= TRANSPARENT_BORDER
}

const median = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1]!

/**
 * Removes a near-uniform background that touches the border. Returns null when the background cannot be separated:
 * the border is not one colour, or the result would remove almost nothing or almost everything.
 * Pixels not connected to the border (a print, a hole enclosed by the garment) are kept.
 */
export function removeBackground(img: Rgba, fixedTolerance?: number): Rgba | null {
  const { width: w, height: h, data } = img
  if (w < 3 || h < 3) return null
  const border = borderIndexes(w, h)
  const r: number[] = []
  const g: number[] = []
  const bl: number[] = []
  for (const i of border) {
    if (data[i * 4 + 3]! < 255) continue
    r.push(data[i * 4]!)
    g.push(data[i * 4 + 1]!)
    bl.push(data[i * 4 + 2]!)
  }
  if (r.length / border.length < UNIFORM_BORDER) return null
  const bg: [number, number, number] = [median(r), median(g), median(bl)]
  const dist = (i: number): number =>
    Math.max(
      Math.abs(data[i * 4]! - bg[0]),
      Math.abs(data[i * 4 + 1]! - bg[1]),
      Math.abs(data[i * 4 + 2]! - bg[2]),
    )
  // Adapt to the photo: the spread of its own border tells how noisy the wall is.
  const spread: number[] = []
  for (const i of border) if (data[i * 4 + 3]! === 255) spread.push(dist(i))
  spread.sort((x, y) => x - y)
  const d90 = spread[Math.floor(spread.length * 0.9)] ?? 0
  const tolerance =
    fixedTolerance ?? Math.max(MIN_TOLERANCE, Math.min(MAX_TOLERANCE, Math.round(d90 * 2) + MIN_TOLERANCE))
  const isBg = (i: number): boolean => data[i * 4 + 3]! === 255 && dist(i) <= tolerance
  let near = 0
  for (const i of border) if (isBg(i)) near++
  if (near / border.length < UNIFORM_BORDER) return null

  // Flood fill from the border over background-coloured pixels (4-connected).
  const gone = new Uint8Array(w * h)
  const stack = new Int32Array(w * h)
  let sp = 0
  let removed = 0
  const push = (i: number) => {
    if (gone[i] || !isBg(i)) return
    gone[i] = 1
    removed++
    stack[sp++] = i
  }
  for (const i of border) push(i)
  while (sp > 0) {
    const i = stack[--sp]!
    const x = i % w
    if (x > 0) push(i - 1)
    if (x < w - 1) push(i + 1)
    if (i >= w) push(i - w)
    if (i < w * (h - 1)) push(i + w)
  }
  const share = removed / (w * h)
  if (share < MIN_REMOVED || share > MAX_REMOVED) return null

  const out = make(w, h)
  out.data.set(data)
  const ring = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    if (gone[i]) continue
    const x = i % w
    ring[i] =
      (x > 0 && gone[i - 1]) ||
      (x < w - 1 && gone[i + 1]) ||
      (i >= w && gone[i - w]) ||
      (i < w * (h - 1) && gone[i + w])
        ? 1
        : 0
  }
  /** A nearby garment pixel (kept and not on the ring) to estimate the foreground colour of an edge pixel. */
  const inner = (i: number): number => {
    const x = i % w
    const y = (i - x) / w
    for (const d of [1, 2, 3])
      for (const [dx, dy] of [
        [d, 0],
        [-d, 0],
        [0, d],
        [0, -d],
      ] as const) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const j = ny * w + nx
        if (!gone[j] && !ring[j]) return j
      }
    return -1
  }
  for (let i = 0; i < w * h; i++) {
    if (gone[i]) {
      out.data[i * 4 + 3] = 0
      continue
    }
    if (!ring[i]) continue
    // One soft ring just inside the cut: coverage = how far the pixel sits between the background and the nearby garment colour.
    const j = inner(i)
    let a: number
    if (j >= 0) {
      let num = 0
      let den = 0
      for (let k = 0; k < 3; k++) {
        const f = data[j * 4 + k]! - bg[k]!
        num += (data[i * 4 + k]! - bg[k]!) * f
        den += f * f
      }
      a = den > 0 ? Math.max(0, Math.min(1, num / den)) : 1
    } else a = Math.min(1, dist(i) / (tolerance * 4))
    if (a >= 0.98) continue
    for (let k = 0; k < 3; k++) {
      const c = (data[i * 4 + k]! - (1 - a) * bg[k]!) / Math.max(a, 0.05)
      out.data[i * 4 + k] = Math.max(0, Math.min(255, Math.round(c)))
    }
    out.data[i * 4 + 3] = Math.round(a * 255)
  }
  return out
}
