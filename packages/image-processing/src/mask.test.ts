import { describe, expect, it } from 'vitest'
import { applyMask, modelInput, type Mask } from './mask'
import { make, type Rgba } from './pixels'
import { applyOpsDetailed, NO_OPS } from './process'

const solid = (w: number, h: number, c: [number, number, number, number]): Rgba => {
  const img = make(w, h)
  for (let i = 0; i < w * h; i++) img.data.set(c, i * 4)
  return img
}
/** A mask whose left `frac` of the width is garment (255) and the rest wall (0). */
const leftMask = (size: number, frac: number): Mask => {
  const data = new Uint8Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data[y * size + x] = x < size * frac ? 255 : 0
  return { size, data }
}
const a = (img: Rgba, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3]!

describe('model input', () => {
  it('averages the picture down to the requested size and flattens transparency onto white', () => {
    const img = make(4, 4)
    for (let i = 0; i < 16; i++) img.data.set(i % 2 ? [0, 0, 0, 255] : [100, 100, 100, 255], i * 4)
    const small = modelInput(img, 2)
    expect(small).toHaveLength(12)
    expect(small[0]).toBe(50) // average of 100 and 0
    const clear = make(2, 2) // fully transparent
    expect([...modelInput(clear, 1)]).toEqual([255, 255, 255])
  })
})

describe('applying a mask', () => {
  it('keeps what the mask marks as garment, clears the rest, and softens only a short ramp', () => {
    const { image, removed } = applyMask(solid(100, 80, [10, 20, 30, 255]), leftMask(64, 0.5))
    expect(a(image, 10, 40)).toBe(255)
    expect(a(image, 90, 40)).toBe(0)
    expect(removed).toBeGreaterThan(0.45)
    expect(removed).toBeLessThan(0.55)
    expect(image.data[0]).toBe(10) // colour untouched
  })
  it('never makes a transparent pixel opaque', () => {
    const img = solid(20, 20, [1, 2, 3, 0])
    expect(a(applyMask(img, leftMask(8, 1)).image, 5, 5)).toBe(0)
  })
  it('stretches the mask over the whole picture, whatever its shape', () => {
    const { image } = applyMask(solid(200, 40, [9, 9, 9, 255]), leftMask(32, 0.25))
    expect(a(image, 30, 20)).toBe(255)
    expect(a(image, 80, 20)).toBe(0)
  })
})

describe('the pipeline with a mask', () => {
  it('cuts, reports a removed background and keeps a before-picture', () => {
    const r = applyOpsDetailed(solid(100, 80, [200, 200, 200, 255]), { ...NO_OPS, mask: leftMask(64, 0.5) })
    expect(r.background).toBe('removed')
    expect(r.before).not.toBeNull()
    expect(a(r.image, 10, 40)).toBe(255)
    expect(a(r.image, 90, 40)).toBe(0)
    expect(r.tolerance).toBeNull() // the slider belongs to the colour method
  })
  it('carries the cut through turns and a crop', () => {
    const turned = applyOpsDetailed(solid(100, 80, [1, 1, 1, 255]), {
      ...NO_OPS,
      turns: 1,
      mask: leftMask(64, 0.5),
    })
    expect(turned.image.width).toBe(80)
    expect(a(turned.image, 40, 10)).toBe(255) // the left half is now the top
    expect(a(turned.image, 40, 90)).toBe(0)
    const cropped = applyOpsDetailed(solid(100, 80, [1, 1, 1, 255]), {
      ...NO_OPS,
      crop: { x: 50, y: 0, width: 50, height: 80 },
      mask: leftMask(64, 0.5),
    })
    expect(a(cropped.image, 25, 40)).toBe(0) // the right half was wall
  })
  it('refuses a mask that keeps or removes everything and leaves the photo as it is', () => {
    for (const frac of [0, 1]) {
      const r = applyOpsDetailed(solid(40, 40, [5, 5, 5, 255]), { ...NO_OPS, mask: leftMask(16, frac) })
      expect(r.background).toBe('unavailable')
      expect(a(r.image, 20, 20)).toBe(255)
      expect(r.before).toBeNull()
    }
  })
  it('does nothing for an image that is already transparent', () => {
    const img = solid(20, 20, [0, 0, 0, 0])
    expect(applyOpsDetailed(img, { ...NO_OPS, mask: leftMask(8, 0.5) }).background).toBe('transparent')
  })
})
