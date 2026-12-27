import { addLayer, emptyComposition, validate, type Composition } from '@smart-wardrobe/domain'
import { describe, expect, it } from 'vitest'
import {
  cascadeSpot,
  flipLayer,
  MAX_BOX,
  MIN_BOX,
  moveLayer,
  nudgeLayer,
  removeLayer,
  replaceLayer,
  rotateLayer,
  scaleLayer,
  topDown,
} from './layers'

const make = (...ids: string[]): Composition =>
  ids.reduce((c, id, i) => addLayer(c, id, cascadeSpot(i)), emptyComposition())
const order = (c: Composition) => [...c.items].sort((a, b) => a.zIndex - b.zIndex).map((p) => p.clothingId)

describe('layers', () => {
  it('removing keeps the stack contiguous and valid', () => {
    const c = removeLayer(make('a', 'b', 'c'), 'b')
    expect(order(c)).toEqual(['a', 'c'])
    expect(validate(c)).toEqual([])
    expect(removeLayer(c, 'zzz')).toBe(c)
  })
  it('reorders one step or to the ends, stays valid, and reports no-ops as the same object', () => {
    const c = make('a', 'b', 'c')
    expect(order(moveLayer(c, 'a', 'forward'))).toEqual(['b', 'a', 'c'])
    expect(order(moveLayer(c, 'a', 'front'))).toEqual(['b', 'c', 'a'])
    expect(order(moveLayer(c, 'c', 'backward'))).toEqual(['a', 'c', 'b'])
    expect(order(moveLayer(c, 'c', 'back'))).toEqual(['c', 'a', 'b'])
    for (const to of ['front', 'forward', 'backward', 'back'] as const)
      expect(validate(moveLayer(c, 'b', to))).toEqual([])
    expect(moveLayer(c, 'c', 'front')).toBe(c)
    expect(moveLayer(c, 'a', 'back')).toBe(c)
    expect(moveLayer(c, 'c', 'forward')).toBe(c)
    expect(moveLayer(c, 'a', 'backward')).toBe(c)
    expect(moveLayer(c, 'nope', 'front')).toBe(c)
    expect(topDown(c).map((p) => p.clothingId)).toEqual(['c', 'b', 'a'])
  })
  it('flip, rotate (wrapping), scale (bounded) and nudge (inside the frame)', () => {
    let c = make('a')
    expect(flipLayer(c, 'a').items[0]!.flipX).toBe(true)
    expect(flipLayer(flipLayer(c, 'a'), 'a').items[0]!.flipX).toBe(false)
    expect(rotateLayer(rotateLayer(c, 'a', 170), 'a', 20).items[0]!.rotation).toBeCloseTo(-170)
    const w = c.items[0]!.width
    expect(scaleLayer(c, 'a', 1.2).items[0]!.width).toBeCloseTo(w * 1.2)
    for (let i = 0; i < 40; i++) c = scaleLayer(c, 'a', 1.5)
    expect(Math.max(c.items[0]!.width, c.items[0]!.height)).toBeCloseTo(MAX_BOX)
    for (let i = 0; i < 80; i++) c = scaleLayer(c, 'a', 0.5)
    expect(Math.min(c.items[0]!.width, c.items[0]!.height)).toBeCloseTo(MIN_BOX)
    expect(nudgeLayer(make('a'), 'a', 5, -5).items[0]).toMatchObject({ centerX: 1, centerY: 0 })
    const p = make('a').items[0]!
    expect(replaceLayer(make('a'), 'a', { ...p, rotation: 33 }).items[0]!.rotation).toBe(33)
    for (const f of [
      flipLayer,
      (x: Composition, id: string) => rotateLayer(x, id, 5),
      (x: Composition, id: string) => scaleLayer(x, id, 2),
      (x: Composition, id: string) => nudgeLayer(x, id, 0.1, 0.1),
    ]) {
      const base = make('a')
      expect(f(base, 'missing')).toBe(base)
    }
  })
  it('cascades new layers so consecutive picks do not hide each other', () => {
    const spots = [0, 1, 2, 3, 4, 5].map((n) => cascadeSpot(n))
    expect(new Set(spots.slice(0, 5).map((s) => s.centerX)).size).toBe(5)
    expect(spots[5]).toEqual(spots[0])
    spots.forEach((s) => expect(s.centerX).toBeGreaterThan(0.4))
  })
})
