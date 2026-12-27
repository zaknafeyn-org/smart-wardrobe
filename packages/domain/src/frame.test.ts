import { describe, expect, it } from 'vitest'
import {
  addLayer,
  deserialize,
  drawSpec,
  emptyComposition,
  frameFor,
  serialize,
  setBackground,
  setRatio,
  validate,
  RATIOS,
} from './composition'

const withItems = () => {
  let c = emptyComposition()
  c = addLayer(c, 'a', { centerX: 0.3, centerY: 0.7, width: 0.5, height: 0.4, rotation: 20 })
  c = addLayer(c, 'b', { centerX: 0.8, centerY: 0.2, width: 0.9, height: 0.9 })
  return c
}

describe('frames and ratios', () => {
  it('has a frame per ratio with the right proportions', () => {
    const [w, h] = [
      (r: (typeof RATIOS)[number]) => frameFor(r).W,
      (r: (typeof RATIOS)[number]) => frameFor(r).H,
    ]
    expect(w('4:5') / h('4:5')).toBeCloseTo(0.8)
    expect(w('1:1') / h('1:1')).toBe(1)
    expect(w('5:4') / h('5:4')).toBeCloseTo(1.25)
  })
  it('a ratio change keeps centers, the drawn size and the picture proportions', () => {
    const c = withItems()
    const asset = { width: 300, height: 500 }
    for (const r of RATIOS) {
      const n = setRatio(c, r)
      expect(n.aspectRatio).toBe(r)
      expect(validate(n)).toEqual([])
      const from = frameFor(c.aspectRatio)
      const to = frameFor(r)
      n.items.forEach((p, i) => {
        const o = c.items[i]!
        expect([p.centerX, p.centerY]).toEqual([o.centerX, o.centerY])
        const d0 = drawSpec(o, asset, from.W, from.H)
        const d1 = drawSpec(p, asset, to.W, to.H)
        // never stretched: same proportions as the source picture
        expect(d1.drawW / d1.drawH).toBeCloseTo(asset.width / asset.height)
        // the drawn size is preserved unless it had to shrink to stay inside the frame
        expect(d1.drawW).toBeLessThanOrEqual(d0.drawW + 1e-9)
        // the box never grows past the frame
        expect(p.width).toBeLessThanOrEqual(1 + 1e-9)
        expect(p.height).toBeLessThanOrEqual(1 + 1e-9)
      })
    }
  })
  it('keeps the drawn size exactly when it fits, and shrinks uniformly when it does not', () => {
    const c = setRatio(withItems(), '5:4')
    const a = c.items[0]!
    expect(a.width * frameFor('5:4').W).toBeCloseTo(0.5 * 800) // same logical width
    const b = c.items[1]!
    expect(Math.max(b.width, b.height)).toBeCloseTo(1) // clamped to the frame
    expect(b.width / b.height).toBeCloseTo(0.64) // (0.9*800/1000) : (0.9*1000/800), scaled together
  })
  it('returns the same object for the same ratio', () => {
    const c = withItems()
    expect(setRatio(c, '4:5')).toBe(c)
  })
  it('the round trip through 1:1 and back is stable for items that fit', () => {
    const c = addLayer(emptyComposition(), 'a', { width: 0.4, height: 0.3 })
    const back = setRatio(setRatio(c, '1:1'), '4:5')
    expect(back.items[0]!.width).toBeCloseTo(0.4)
    expect(back.items[0]!.height).toBeCloseTo(0.3)
  })
})

describe('backgrounds', () => {
  it('defaults to white and accepts transparent or a custom color', () => {
    const c = emptyComposition()
    expect(c.background).toBe('#ffffff')
    expect(setBackground(c, null).background).toBeNull()
    expect(setBackground(c, '#A1b2C3').background).toBe('#A1b2C3')
  })
  it('ignores values that are not #RRGGBB', () => {
    const c = emptyComposition()
    for (const bad of ['red', '#fff', '#12345g', 'ffffff', '#1234567', 'rgb(0,0,0)'])
      expect(setBackground(c, bad)).toBe(c)
  })
  it('validate and deserialize reject a malformed background or ratio', () => {
    const c = emptyComposition()
    expect(validate({ ...c, background: 'blue' })).toContain('background')
    expect(validate({ ...c, aspectRatio: '16:9' as never })).toContain('aspectRatio')
    expect(() => deserialize(JSON.stringify({ ...c, background: 'blue' }))).toThrow(/background/)
    const ok = { ...c, aspectRatio: '1:1' as const, background: null }
    expect(deserialize(serialize(ok))).toEqual(ok)
  })
})
