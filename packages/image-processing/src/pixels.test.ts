import { describe, expect, it } from 'vitest'
import {
  contentBounds,
  crop,
  fitWithin,
  flipHorizontal,
  hasTransparency,
  make,
  rotateQuarter,
  trimTransparent,
  type Rgba,
} from './pixels'

/** Pixel (x,y) gets a unique red value so movement is observable. */
const grid = (w: number, h: number): Rgba => {
  const img = make(w, h)
  for (let i = 0; i < w * h; i++) img.data.set([i + 1, 0, 0, 255], i * 4)
  return img
}
const reds = (img: Rgba) => Array.from({ length: img.width * img.height }, (_, i) => img.data[i * 4])

describe('rotate and flip', () => {
  it('turns clockwise and swaps dimensions', () => {
    const r = rotateQuarter(grid(3, 2), 1) // [[1,2,3],[4,5,6]] -> [[4,1],[5,2],[6,3]]
    expect([r.width, r.height]).toEqual([2, 3])
    expect(reds(r)).toEqual([4, 1, 5, 2, 6, 3])
  })
  it('handles half turns, three quarters, wraparound and negative turns', () => {
    expect(reds(rotateQuarter(grid(3, 2), 2))).toEqual([6, 5, 4, 3, 2, 1])
    expect(reds(rotateQuarter(grid(3, 2), 3))).toEqual([3, 6, 2, 5, 1, 4])
    expect(reds(rotateQuarter(grid(3, 2), 5))).toEqual(reds(rotateQuarter(grid(3, 2), 1)))
    expect(reds(rotateQuarter(grid(3, 2), -1))).toEqual(reds(rotateQuarter(grid(3, 2), 3)))
    const g = grid(3, 2)
    expect(rotateQuarter(g, 0)).toBe(g)
    expect(rotateQuarter(g, 4)).toBe(g)
  })
  it('four quarter turns restore the image', () => {
    const g = grid(5, 3)
    expect(reds(rotateQuarter(rotateQuarter(rotateQuarter(rotateQuarter(g, 1), 1), 1), 1))).toEqual(reds(g))
  })
  it('flips horizontally and twice is identity', () => {
    expect(reds(flipHorizontal(grid(3, 2)))).toEqual([3, 2, 1, 6, 5, 4])
    expect(reds(flipHorizontal(flipHorizontal(grid(3, 2))))).toEqual(reds(grid(3, 2)))
  })
})

describe('crop', () => {
  it('extracts a rectangle', () =>
    expect(reds(crop(grid(3, 3), { x: 1, y: 1, width: 2, height: 2 }))).toEqual([5, 6, 8, 9]))
  it('clamps to the image', () => {
    const c = crop(grid(3, 3), { x: -5, y: -1, width: 100, height: 3 })
    expect([c.width, c.height]).toEqual([3, 2])
  })
  it('rejects an empty result', () =>
    expect(() => crop(grid(3, 3), { x: 5, y: 0, width: 2, height: 2 })).toThrow('empty_crop'))
})

describe('transparency', () => {
  const sprite = () => {
    const img = make(6, 5) // fully transparent
    for (const [x, y] of [
      [2, 1],
      [3, 3],
    ])
      img.data.set([9, 9, 9, 255], (y! * 6 + x!) * 4)
    return img
  }
  it('detects any non-opaque pixel', () => {
    expect(hasTransparency(grid(2, 2))).toBe(false)
    expect(hasTransparency(sprite())).toBe(true)
  })
  it('finds the content bounds', () =>
    expect(contentBounds(sprite())).toEqual({ x: 2, y: 1, width: 2, height: 3 }))
  it('ignores near-transparent noise under the threshold', () => {
    const img = sprite()
    img.data[3] = 5
    expect(contentBounds(img)).toEqual({ x: 2, y: 1, width: 2, height: 3 })
  })
  it('trims margins and leaves an opaque or empty image alone', () => {
    const t = trimTransparent(sprite())
    expect([t.width, t.height]).toEqual([2, 3])
    const opaque = grid(2, 2)
    expect(trimTransparent(opaque)).toBe(opaque)
    const empty = make(3, 3)
    expect(contentBounds(empty)).toBeNull()
    expect(trimTransparent(empty)).toBe(empty)
  })
})

describe('fitWithin', () => {
  it('never upscales', () => {
    const g = grid(10, 5)
    expect(fitWithin(g, 20)).toBe(g)
  })
  it('keeps aspect ratio and the longest side limit', () => {
    const r = fitWithin(make(2000, 1000), 500)
    expect([r.width, r.height]).toEqual([500, 250])
  })
  it('averages colour area-wise', () => {
    const img = make(2, 2)
    img.data.set([0, 0, 0, 255, 100, 0, 0, 255, 100, 0, 0, 255, 200, 0, 0, 255])
    const r = fitWithin(img, 1)
    expect(Array.from(r.data)).toEqual([100, 0, 0, 255])
  })
  it('does not bleed transparent colour into edges', () => {
    const img = make(2, 1)
    img.data.set([255, 0, 0, 255, 0, 255, 0, 0]) // opaque red next to fully transparent green
    const r = fitWithin(img, 1)
    expect(r.data[0]).toBe(255)
    expect(r.data[1]).toBe(0)
    expect(r.data[3]).toBe(128)
  })
  it('keeps a transparent area transparent', () => expect(fitWithin(make(4, 4), 2).data[3]).toBe(0))
})
