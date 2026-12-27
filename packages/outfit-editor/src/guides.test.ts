import { addLayer, emptyComposition, frameFor } from '@smart-wardrobe/domain'
import { describe, expect, it } from 'vitest'
import { boundsOf, snapPlacement } from './guides'

const F = frameFor('4:5')
const asset = { width: 100, height: 100 }
const put = (id: string, p: object) => addLayer(emptyComposition(), id, p).items[0]!

describe('guides', () => {
  it('bounds follow rotation', () => {
    const p = put('a', { centerX: 0.5, centerY: 0.5, width: 0.25, height: 0.25, rotation: 45 })
    const b = boundsOf(p, asset, F)
    expect(b.cx).toBe(400)
    expect(b.right - b.left).toBeCloseTo(200 * Math.SQRT2, 3)
    const flat = boundsOf({ ...p, rotation: 0 }, asset, F)
    expect(flat.right - flat.left).toBeCloseTo(200)
  })
  it('snaps the center to the frame center within the tolerance and reports the guide', () => {
    const p = put('a', { centerX: 0.5 + 3 / 800, centerY: 0.3, width: 0.25, height: 0.25 })
    const r = snapPlacement(p, asset, [], F, 6)
    expect(r.placement.centerX).toBeCloseTo(0.5)
    expect(r.guides).toContainEqual({ axis: 'x', at: 400 })
    expect(r.placement.centerY).toBe(0.3)
  })
  it('snaps an edge to the frame edge and to another layer', () => {
    const p = put('a', { centerX: 0.125 + 2 / 800, centerY: 0.5, width: 0.25, height: 0.25 })
    const edge = snapPlacement(p, asset, [], F, 6)
    expect(boundsOf(edge.placement, asset, F).left).toBeCloseTo(0)
    const other = put('b', { centerX: 0.8, centerY: 0.2, width: 0.2, height: 0.2 })
    const q = put('a', { centerX: 0.3, centerY: 0.2 + 4 / 1000, width: 0.2, height: 0.2 })
    const r = snapPlacement(q, asset, [{ placement: other, asset }], F, 6)
    expect(r.placement.centerY).toBeCloseTo(0.2)
    expect(
      r.guides.some((g) => g.axis === 'y' && [120, 200, 280].some((v) => Math.abs(g.at - v) < 1e-6)),
    ).toBe(true)
  })
  it('does not move anything beyond the tolerance and picks the nearest candidate', () => {
    const p = put('a', { centerX: 0.33, centerY: 0.4, width: 0.2, height: 0.2 })
    const r = snapPlacement(p, asset, [], F, 6)
    expect(r.placement).toEqual(p)
    expect(r.guides).toEqual([])
    const near = put('a', { centerX: 0.5 + 2 / 800, centerY: 0.5 - 5 / 1000, width: 0.2, height: 0.2 })
    const s = snapPlacement(near, asset, [], F, 6)
    expect(s.guides).toHaveLength(2)
  })
})
