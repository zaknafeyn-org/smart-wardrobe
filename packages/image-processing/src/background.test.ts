import { describe, expect, it } from 'vitest'
import {
  autoTolerance,
  cutBackground,
  hasTransparentBackground,
  MAX_SLIDER_TOLERANCE,
  removeBackground,
} from './background'
import { applyOpsDetailed, NO_OPS } from './process'
import { make, type Rgba } from './pixels'

type Px = [number, number, number, number]
/** A generated "garment photo": `bg` everywhere, a filled rectangle of `fg`, optional hole and noise. */
function photo(
  w: number,
  h: number,
  bg: Px,
  fg: Px,
  opts: { hole?: boolean; noise?: number; rect?: [number, number, number, number] } = {},
): Rgba {
  const img = make(w, h)
  const [x0, y0, x1, y1] = opts.rect ?? [
    Math.floor(w * 0.25),
    Math.floor(h * 0.2),
    Math.floor(w * 0.75),
    Math.floor(h * 0.85),
  ]
  let seed = 7
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const inside = x >= x0 && x < x1 && y >= y0 && y < y1
      const hole = opts.hole && x >= x0 + 8 && x < x0 + 16 && y >= y0 + 8 && y < y0 + 16
      const c = inside && !hole ? fg : bg
      const n = Math.round((opts.noise ?? 0) * rnd())
      img.data.set(
        [
          Math.max(0, Math.min(255, c[0] + n)),
          Math.max(0, Math.min(255, c[1] + n)),
          Math.max(0, Math.min(255, c[2] + n)),
          c[3],
        ],
        (y * w + x) * 4,
      )
    }
  return img
}
const alphaAt = (img: Rgba, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3]!
const WHITE: Px = [255, 255, 255, 255]
const BLACK: Px = [20, 20, 20, 255]

describe('detecting an existing transparent background', () => {
  it('sees a transparent border and ignores an opaque one', () => {
    expect(hasTransparentBackground(photo(60, 80, [0, 0, 0, 0], BLACK))).toBe(true)
    expect(hasTransparentBackground(photo(60, 80, WHITE, BLACK))).toBe(false)
  })
  it('is not fooled by a single soft pixel (stricter than any-pixel alpha)', () => {
    const img = photo(60, 80, WHITE, BLACK)
    img.data[3] = 10
    expect(hasTransparentBackground(img)).toBe(false)
  })
  it('a garment touching one edge of a transparent image is still transparent', () => {
    expect(hasTransparentBackground(photo(60, 80, [0, 0, 0, 0], BLACK, { rect: [0, 30, 6, 50] }))).toBe(true)
  })
})

describe('removing a plain background', () => {
  it.each([
    ['white', [255, 255, 255, 255] as Px],
    ['light grey', [236, 236, 236, 255] as Px],
    ['coloured wall', [190, 200, 170, 255] as Px],
  ])('cuts a %s background and keeps the garment', (_n, bg) => {
    const out = removeBackground(photo(100, 120, bg, BLACK, { noise: 5 }))!
    expect(out).not.toBeNull()
    expect(alphaAt(out, 2, 2)).toBe(0)
    expect(alphaAt(out, 97, 117)).toBe(0)
    expect(alphaAt(out, 50, 70)).toBe(255)
  })
  it('keeps the garment colours untouched away from the edge', () => {
    const out = removeBackground(photo(100, 120, WHITE, [30, 90, 200, 255]))!
    const i = (60 * 100 + 50) * 4
    expect([...out.data.subarray(i, i + 4)]).toEqual([30, 90, 200, 255])
  })
  it('keeps an enclosed hole of background colour (not connected to the border)', () => {
    const out = removeBackground(photo(100, 120, WHITE, BLACK, { hole: true }))!
    expect(alphaAt(out, 25 + 12, 24 + 12)).toBe(255)
  })
  it('removes background that is connected to the border through a gap', () => {
    const img = photo(100, 120, WHITE, BLACK)
    for (let y = 24; y < 40; y++) for (let x = 50; x < 54; x++) img.data.set(WHITE, (y * 100 + x) * 4) // a slot to the outside
    for (let y = 0; y < 24; y++) for (let x = 50; x < 54; x++) img.data.set(WHITE, (y * 100 + x) * 4)
    const out = removeBackground(img)!
    expect(alphaAt(out, 51, 30)).toBe(0)
  })
  it('leaves no solid white halo on a soft edge', () => {
    const img = photo(100, 120, WHITE, BLACK)
    // a 1px anti-aliased ring of mid grey around the garment
    for (let x = 26; x <= 73; x++) img.data.set([140, 140, 140, 255], (23 * 100 + x) * 4)
    const out = removeBackground(img)!
    const a = alphaAt(out, 50, 23)
    expect(a).toBeLessThan(255)
    expect(a).toBeGreaterThan(0)
    expect(out.data[(23 * 100 + 50) * 4]!).toBeLessThan(140) // colour unmixed from white: darker, not a light fringe
  })
  it('cuts a small item that fills only a few percent of the photo', () => {
    const out = removeBackground(photo(100, 120, WHITE, BLACK, { rect: [40, 48, 60, 72] }))!
    expect(out).not.toBeNull()
    expect(alphaAt(out, 50, 60)).toBe(255)
    expect(alphaAt(out, 5, 5)).toBe(0)
  })
  it('keeps a pale garment on a clean white wall (tight tolerance for a clean border)', () => {
    const out = removeBackground(photo(100, 120, WHITE, [232, 232, 232, 255]))!
    expect(out).not.toBeNull()
    expect(alphaAt(out, 50, 60)).toBe(255)
    expect(alphaAt(out, 5, 5)).toBe(0)
  })
  it('still cuts a noisy (JPEG-like) wall by loosening the tolerance with the border noise', () => {
    const out = removeBackground(photo(100, 120, WHITE, BLACK, { noise: 14 }))!
    expect(out).not.toBeNull()
    expect(alphaAt(out, 3, 3)).toBe(0)
    expect(alphaAt(out, 97, 60)).toBe(0)
    expect(alphaAt(out, 50, 60)).toBe(255)
  })
  it('does not remove a white garment on a white background wholesale', () => {
    const out = removeBackground(photo(100, 120, WHITE, [250, 250, 250, 255]))
    expect(out).toBeNull() // garment is within tolerance of the background: nothing separable remains
  })
})

describe('when the background cannot be separated', () => {
  it('a busy border returns null', () => {
    const img = photo(100, 120, WHITE, BLACK)
    for (let i = 0; i < 100 * 120; i++) {
      const x = i % 100
      const y = Math.floor(i / 100)
      if (x < 3 || y < 3 || x > 96 || y > 116)
        img.data.set([(x * 53) % 256, (y * 97) % 256, (x * y) % 256, 255], i * 4)
    }
    expect(removeBackground(img)).toBeNull()
  })
  it('a fully uniform image returns null instead of an empty cutout', () => {
    expect(removeBackground(photo(50, 50, WHITE, WHITE))).toBeNull()
  })
  it('an image with nothing to remove returns null', () => {
    expect(removeBackground(photo(50, 50, [255, 255, 255, 0], BLACK))).toBeNull()
  })
  it('tiny images return null', () => {
    expect(removeBackground(make(2, 2))).toBeNull()
  })
})

describe('the edit pipeline', () => {
  it('reports the outcome and only cuts when asked', () => {
    const src = photo(100, 120, WHITE, BLACK)
    expect(applyOpsDetailed(src, NO_OPS).background).toBe('present')
    const cut = applyOpsDetailed(src, { ...NO_OPS, cutout: true })
    expect(cut.background).toBe('removed')
    expect(alphaAt(cut.image, 0, 0)).toBe(0)
    expect(applyOpsDetailed(photo(50, 50, [0, 0, 0, 0], BLACK), { ...NO_OPS, cutout: true }).background).toBe(
      'transparent',
    )
    expect(applyOpsDetailed(photo(50, 50, WHITE, WHITE), { ...NO_OPS, cutout: true }).background).toBe(
      'unavailable',
    )
  })
  it('cuts after rotating so the border examined is the stored one, then trims tightly', () => {
    const out = applyOpsDetailed(photo(100, 120, WHITE, BLACK), {
      turns: 1,
      flip: false,
      trim: true,
      cutout: true,
    })
    expect(out.background).toBe('removed')
    expect(out.image.width).toBeLessThan(120)
    expect(out.image.height).toBeLessThan(100)
  })
})

describe('tolerance control and enclosed areas', () => {
  /** White wall, a dark garment, and a soft grey shadow band three pixels wide around the garment. */
  const withShadow = (): Rgba => {
    const img = photo(100, 120, WHITE, BLACK)
    for (let y = 0; y < 120; y++)
      for (let x = 0; x < 100; x++) {
        const inside = x >= 25 && x < 75 && y >= 24 && y < 102
        const band = !inside && x >= 22 && x < 78 && y >= 21 && y < 105
        if (band) img.data.set([212, 212, 212, 255], (y * 100 + x) * 4)
      }
    return img
  }
  const SHADOW = (img: Rgba) => alphaAt(img, 23, 60) // inside the band, left of the garment

  it('reports the automatic value and the one used', () => {
    const r = cutBackground(withShadow())
    expect(r.tolerance).toBe(r.auto)
    expect(r.auto).toBeGreaterThanOrEqual(6)
    expect(cutBackground(withShadow(), { tolerance: 40 }).tolerance).toBe(40)
    expect(cutBackground(withShadow(), { tolerance: 40 }).auto).toBe(r.auto)
  })
  it('left (exact colour) and the automatic value keep the shadow band; the right takes it', () => {
    const exact = cutBackground(withShadow(), { tolerance: 0 }).image!
    expect(SHADOW(exact)).toBe(255)
    expect(alphaAt(exact, 3, 3)).toBe(0) // the exact wall colour still goes
    expect(SHADOW(cutBackground(withShadow()).image!)).toBe(255) // the halo "wrapped" look
    const wide = cutBackground(withShadow(), { tolerance: 50 }).image!
    expect(SHADOW(wide)).toBe(0)
    expect(alphaAt(wide, 50, 60)).toBe(255) // the garment stays
  })
  it('removing more never removes less', () => {
    const count = (t: number) => {
      const img = cutBackground(withShadow(), { tolerance: t }).image!
      let n = 0
      for (let i = 3; i < img.data.length; i += 4) if (img.data[i] === 0) n++
      return n
    }
    const counts = [0, 10, 30, 60, 80].map(count)
    expect([...counts].sort((a, b) => a - b)).toEqual(counts)
    expect(counts[4]).toBeGreaterThan(counts[0]!)
  })
  it('clamps the slider to its range', () => {
    expect(cutBackground(withShadow(), { tolerance: 500 }).tolerance).toBe(MAX_SLIDER_TOLERANCE)
    expect(cutBackground(withShadow(), { tolerance: -5 }).tolerance).toBe(0)
  })
  it('an explicit exact value may remove little; the automatic value still refuses a non-separation', () => {
    const noisy = photo(100, 120, WHITE, BLACK, { noise: 14 })
    expect(cutBackground(noisy, { tolerance: 0 }).image).not.toBeNull()
    expect(cutBackground(photo(50, 50, WHITE, WHITE)).image).toBeNull()
    expect(cutBackground(busyBorder()).auto).toBeNull() // no plain wall: no automatic value to offer
  })
  it('a value that would remove the whole photo is refused but reports the wall it found', () => {
    const pale = photo(100, 120, WHITE, [235, 235, 235, 255])
    expect(cutBackground(pale).image).not.toBeNull() // automatic: the wall goes, the pale garment stays
    const all = cutBackground(pale, { tolerance: 80 })
    expect(all.image).toBeNull()
    expect(all.auto).not.toBeNull() // so a slider can still offer the way back
    expect(all.tolerance).toBe(80)
  })
  it('keeps an enclosed area by default and removes it when asked, with the cut edge softened', () => {
    const img = photo(100, 120, WHITE, BLACK, { hole: true })
    const off = cutBackground(img).image!
    expect(alphaAt(off, 25 + 12, 24 + 12)).toBe(255)
    const on = cutBackground(img, { enclosed: true }).image!
    expect(alphaAt(on, 25 + 12, 24 + 12)).toBe(0)
    expect(alphaAt(on, 50, 70)).toBe(255) // the garment itself is untouched
    expect(alphaAt(on, 3, 3)).toBe(0)
  })
  it('the old helpers behave as before', () => {
    expect(removeBackground(withShadow())).not.toBeNull()
    expect(autoTolerance(withShadow())).toBe(cutBackground(withShadow()).auto)
    expect(autoTolerance(busyBorder())).toBeNull()
  })
})
function busyBorder(): Rgba {
  const img = photo(100, 120, WHITE, BLACK)
  for (let i = 0; i < 100 * 120; i++) {
    const x = i % 100
    const y = Math.floor(i / 100)
    if (x < 3 || y < 3 || x > 96 || y > 116)
      img.data.set([(x * 53) % 256, (y * 97) % 256, (x * y) % 256, 255], i * 4)
  }
  return img
}
