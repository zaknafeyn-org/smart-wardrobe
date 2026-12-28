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

/** Slider range: 0 removes only the exact background colour; the top takes nearby colours and soft shadows. */
export const MAX_SLIDER_TOLERANCE = 80

export type CutOptions = {
  /** Per-channel distance from the background colour still removed. Omitted: chosen automatically from the border noise. */
  tolerance?: number
  /** Also remove background-coloured areas that are not connected to the border (enclosed by the garment). */
  enclosed?: boolean
}
export type CutResult = {
  /** Null when the background cannot be separated. */
  image: Rgba | null
  /** The tolerance used (the automatic one when none was given), also when `image` is null. */
  tolerance: number
  /** The automatic tolerance for this photo, the slider's starting point; null when the photo has no plain wall. */
  auto: number | null
}

/** The wall colour (median of the opaque border) and how noisy the border is; null when the border is not one colour. */
function wall(img: Rgba): { bg: [number, number, number]; auto: number } | null {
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
  const spread: number[] = []
  for (const i of border)
    if (data[i * 4 + 3]! === 255)
      spread.push(
        Math.max(
          Math.abs(data[i * 4]! - bg[0]),
          Math.abs(data[i * 4 + 1]! - bg[1]),
          Math.abs(data[i * 4 + 2]! - bg[2]),
        ),
      )
  spread.sort((x, y) => x - y)
  const d90 = spread[Math.floor(spread.length * 0.9)] ?? 0
  // Adapt to the photo: the spread of its own border tells how noisy the wall is.
  const auto = Math.max(MIN_TOLERANCE, Math.min(MAX_TOLERANCE, Math.round(d90 * 2) + MIN_TOLERANCE))
  const near = border.filter(
    (i) =>
      data[i * 4 + 3]! === 255 &&
      Math.max(
        Math.abs(data[i * 4]! - bg[0]),
        Math.abs(data[i * 4 + 1]! - bg[1]),
        Math.abs(data[i * 4 + 2]! - bg[2]),
      ) <= auto,
  ).length
  return near / border.length < UNIFORM_BORDER ? null : { bg, auto }
}

/** The automatic tolerance of a photo, or null when its border is not one colour. */
export const autoTolerance = (img: Rgba): number | null => wall(img)?.auto ?? null

/**
 * Removes a near-uniform background. By default only the part connected to the border goes (a print or a hole enclosed
 * by the garment stays); `enclosed` removes every area of the wall colour. Returns `image: null` when the background
 * cannot be separated: the border is not one colour, or the result would remove almost nothing (automatic tolerance
 * only) or almost everything.
 */
export function cutBackground(img: Rgba, opts: CutOptions = {}): CutResult {
  const { width: w, height: h, data } = img
  const found = wall(img)
  if (!found) return { image: null, tolerance: opts.tolerance ?? MIN_TOLERANCE, auto: null }
  const { bg, auto } = found
  const tolerance = Math.max(0, Math.min(MAX_SLIDER_TOLERANCE, Math.round(opts.tolerance ?? auto)))
  const dist = (i: number): number =>
    Math.max(
      Math.abs(data[i * 4]! - bg[0]),
      Math.abs(data[i * 4 + 1]! - bg[1]),
      Math.abs(data[i * 4 + 2]! - bg[2]),
    )
  const isBg = (i: number): boolean => data[i * 4 + 3]! === 255 && dist(i) <= tolerance
  const gone = new Uint8Array(w * h)
  let removed = 0
  if (opts.enclosed) {
    for (let i = 0; i < w * h; i++)
      if (isBg(i)) {
        gone[i] = 1
        removed++
      }
  } else {
    // Flood fill from the border over background-coloured pixels (4-connected).
    const stack = new Int32Array(w * h)
    let sp = 0
    const push = (i: number) => {
      if (gone[i] || !isBg(i)) return
      gone[i] = 1
      removed++
      stack[sp++] = i
    }
    for (const i of borderIndexes(w, h)) push(i)
    while (sp > 0) {
      const i = stack[--sp]!
      const x = i % w
      if (x > 0) push(i - 1)
      if (x < w - 1) push(i + 1)
      if (i >= w) push(i - w)
      if (i < w * (h - 1)) push(i + w)
    }
  }
  const share = removed / (w * h)
  // An explicit tolerance is the person's choice: removing little is allowed, removing everything is not.
  if (share > MAX_REMOVED || (opts.tolerance === undefined && share < MIN_REMOVED))
    return { image: null, tolerance, auto }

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
  return { image: out, tolerance, auto }
}

/** The cut image alone (null when it cannot be separated). */
export const removeBackground = (img: Rgba, fixedTolerance?: number): Rgba | null =>
  cutBackground(img, { tolerance: fixedTolerance }).image
