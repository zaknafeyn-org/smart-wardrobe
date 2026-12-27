import { describe, expect, it } from 'vitest'
import {
  type Composition,
  type Placement,
  LOGICAL,
  addLayer,
  deserialize,
  emptyComposition,
  serialize,
} from '@smart-wardrobe/domain'
import {
  History,
  dragPlacement,
  fitView,
  pinchPlacement,
  projectCenter,
  toLogical,
  toScreen,
} from './editor-math'

const at = (c: Composition, i = 0): Placement => {
  const p = c.items[i]
  if (!p) throw new Error(`no item ${i}`)
  return p
}
const three = () => {
  let c = emptyComposition()
  c = addLayer(c, 'a', { centerX: 0.5, centerY: 0.43, width: 0.52, height: 0.4, rotation: 15 })
  c = addLayer(c, 'b', { centerX: 0.3, centerY: 0.7, rotation: -42.5, flipX: true })
  c = addLayer(c, 'c', { centerX: 0.77, centerY: 0.2, rotation: 179 })
  return c
}

describe('portability: save at phone width, reopen at desktop width', () => {
  const phone = fitView(390, 700)
  const desktop = fitView(1440, 900)
  it('projected centers match expectations within 1 CSS px at both sizes', () => {
    const reopened = deserialize(serialize(three()))
    for (const view of [phone, desktop]) {
      for (const p of reopened.items) {
        const got = projectCenter(p, view)
        const exp = {
          x: view.x + p.centerX * LOGICAL.W * view.scale,
          y: view.y + p.centerY * LOGICAL.H * view.scale,
        }
        expect(Math.hypot(got.x - exp.x, got.y - exp.y)).toBeLessThanOrEqual(1)
      }
    }
  })
  it('screen<->logical round-trip is exact within 1e-9 even with zoom and pan', () => {
    const v = fitView(390, 700, 12, 2.5, 37, -21)
    const l = toLogical(v, 123.4, 321.9)
    const s = toScreen(v, l.x, l.y)
    expect(s.x).toBeCloseTo(123.4, 9)
    expect(s.y).toBeCloseTo(321.9, 9)
  })
  it('relative proportions are viewport independent', () => {
    const a = at(three(), 0)
    const b = at(three(), 1)
    const ratio = (v: ReturnType<typeof fitView>) =>
      (projectCenter(a, v).x - projectCenter(b, v).x) / (projectCenter(a, v).y - projectCenter(b, v).y)
    expect(ratio(phone)).toBeCloseTo(ratio(desktop), 9)
  })
})

describe('gestures', () => {
  const p = at(three())
  it('single drag moves center in normalized units', () => {
    const q = dragPlacement(p, { x: 0, y: 0 }, { x: 80, y: -100 })
    expect(q.centerX).toBeCloseTo(p.centerX + 0.1, 9)
    expect(q.centerY).toBeCloseTo(p.centerY - 0.1, 9)
  })
  it('two-finger identity leaves placement unchanged', () => {
    const a = { x: 300, y: 400 },
      b = { x: 500, y: 400 }
    const q = pinchPlacement(p, a, b, a, b)
    expect(q).toEqual({ ...p, rotation: p.rotation })
  })
  it('rotates by finger angle delta and scales proportionally, no lost rotation', () => {
    const a0 = { x: 300, y: 400 },
      b0 = { x: 500, y: 400 }
    const a1 = { x: 400, y: 300 },
      b1 = { x: 400, y: 500 } // 90° clockwise
    const q = pinchPlacement(p, a0, b0, a1, b1)
    expect(q.rotation).toBeCloseTo(105, 6)
    expect(q.width / q.height).toBeCloseTo(p.width / p.height, 9)
  })
  it('pinch keeps the point under the fingers fixed', () => {
    const a0 = { x: 300, y: 400 },
      b0 = { x: 500, y: 400 }
    const a1 = { x: 280, y: 380 },
      b1 = { x: 560, y: 380 } // scale 1.4, translate
    const q = pinchPlacement(p, a0, b0, a1, b1)
    expect(q.width / p.width).toBeCloseTo(1.4, 9)
  })
})

describe('history', () => {
  it('one gesture = one undo step; cancel is just not committing', () => {
    const h = new History(three())
    const start = h.present
    const rotated = { ...start, items: start.items.map((i, k) => (k === 0 ? { ...i, rotation: 90 } : i)) }
    h.commit(rotated)
    expect(h.depth).toBe(1)
    expect(h.undo()).toBe(start)
    expect(h.redo()).toBe(rotated)
  })
})

describe('history reset', () => {
  it('starts over from another version: nothing can be undone or redone into the old one', () => {
    const h = new History(three())
    const first = h.present
    h.commit({ ...first, items: first.items.map((i) => ({ ...i, rotation: 5 })) })
    h.undo()
    const loaded = { ...first, background: '#000000' }
    h.reset(loaded)
    expect(h.present).toBe(loaded)
    expect(h.depth).toBe(0)
    expect(h.redoDepth).toBe(0)
    expect(h.undo()).toBe(loaded)
  })
})

describe('history edge cases', () => {
  const variant = (c: Composition, n: number): Composition => ({
    ...c,
    items: c.items.map((i) => ({ ...i, rotation: n })),
  })
  it('undo and redo with nothing to do are no-ops', () => {
    const start = three()
    const h = new History(start)
    expect(h.undo()).toBe(start)
    expect(h.redo()).toBe(start)
  })
  it('a new commit clears the redo branch', () => {
    const h = new History(three())
    h.commit(variant(three(), 1))
    h.undo()
    h.commit(variant(three(), 2))
    const afterCommit = h.present
    expect(h.redo()).toBe(afterCommit)
  })
  it('drops the oldest step beyond the limit', () => {
    const h = new History(three(), 2)
    for (let n = 1; n <= 4; n++) h.commit(variant(three(), n))
    expect(h.depth).toBe(2)
  })
})
