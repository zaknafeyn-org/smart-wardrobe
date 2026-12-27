import { frameFor } from '@smart-wardrobe/domain'
import { describe, expect, it } from 'vitest'
import { fitView, toLogical } from './editor-math'
import { FLAT, isTap, MAX_ZOOM, MIN_ZOOM, modeOnDown, panBy, pinchView, viewOf, zoomAt } from './view'

const F = frameFor('4:5')
const [VW, VH] = [390, 700]

describe('zoom and pan', () => {
  it('zoom keeps the logical point under the anchor where it is', () => {
    const anchor = { x: 250, y: 300 }
    const before = toLogical(viewOf(VW, VH, FLAT, F), anchor.x, anchor.y)
    const z = zoomAt(VW, VH, FLAT, F, 2.5, anchor)
    const after = toLogical(viewOf(VW, VH, z, F), anchor.x, anchor.y)
    expect(after.x).toBeCloseTo(before.x, 6)
    expect(after.y).toBeCloseTo(before.y, 6)
    expect(z.zoom).toBeCloseTo(2.5)
  })
  it('bounds zoom and returns the same state at a bound', () => {
    expect(zoomAt(VW, VH, FLAT, F, 0.2, { x: 0, y: 0 })).toBe(FLAT)
    const max = zoomAt(VW, VH, FLAT, F, 1000, { x: 195, y: 350 })
    expect(max.zoom).toBe(MAX_ZOOM)
    expect(zoomAt(VW, VH, max, F, 2, { x: 195, y: 350 })).toBe(max)
    expect(MIN_ZOOM).toBe(1)
  })
  it('pan is limited so part of the frame stays visible, in every direction', () => {
    const z = zoomAt(VW, VH, FLAT, F, 3, { x: 195, y: 350 })
    for (const [dx, dy] of [
      [1e5, 0],
      [-1e5, 0],
      [0, 1e5],
      [0, -1e5],
    ] as const) {
      const p = panBy(VW, VH, z, F, dx, dy)
      const v = viewOf(VW, VH, p, F)
      const w = F.W * v.scale
      const h = F.H * v.scale
      // an edge can be brought to the viewport edge (plus padding) but never past it
      expect(v.x).toBeLessThanOrEqual(12 + 1e-6)
      expect(v.x + w).toBeGreaterThanOrEqual(VW - 12 - 1e-6)
      expect(v.y).toBeLessThanOrEqual(12 + 1e-6)
      expect(v.y + h).toBeGreaterThanOrEqual(VH - 12 - 1e-6)
    }
  })
  it('fitting is independent of the ratio: the whole frame is visible at zoom 1', () => {
    for (const r of ['4:5', '1:1', '5:4'] as const) {
      const v = fitView(VW, VH, 12, 1, 0, 0, frameFor(r))
      expect(v.x).toBeGreaterThanOrEqual(11.99)
      expect(v.x + frameFor(r).W * v.scale).toBeLessThanOrEqual(VW - 11.99)
      expect(v.y + frameFor(r).H * v.scale).toBeLessThanOrEqual(VH - 11.99)
    }
  })
  it('two fingers on empty canvas zoom about the midpoint and follow it', () => {
    const a0 = { x: 150, y: 300 }
    const b0 = { x: 250, y: 300 }
    const out = pinchView(VW, VH, FLAT, F, a0, b0, { x: 100, y: 300 }, { x: 300, y: 300 })
    expect(out.zoom).toBeCloseTo(2)
    const moved = pinchView(VW, VH, FLAT, F, a0, b0, { x: 150, y: 340 }, { x: 250, y: 340 })
    expect(moved.zoom).toBe(1)
    expect(moved.panY).toBeCloseTo(0) // at zoom 1 the whole frame is visible and cannot be dragged away
    expect(moved.panX).toBeCloseTo(0)
  })
})

describe('gesture arbitration', () => {
  it('the first finger decides and later fingers join the same gesture', () => {
    expect(modeOnDown('idle', 'a')).toBe('item')
    expect(modeOnDown('idle', null)).toBe('view')
    expect(modeOnDown('item', null)).toBe('item') // second finger lands on empty canvas: still the layer
    expect(modeOnDown('view', 'a')).toBe('view') // second finger lands on a layer: still the view
  })
  it('tells a tap from a pan', () => {
    expect(isTap({ x: 0, y: 0 }, { x: 3, y: 3 })).toBe(true)
    expect(isTap({ x: 0, y: 0 }, { x: 20, y: 0 })).toBe(false)
  })
})
