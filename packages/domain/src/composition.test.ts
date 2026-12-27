import { describe, expect, it } from 'vitest'
import {
  type Composition,
  type Placement,
  MAX_LAYERS,
  addLayer,
  deserialize,
  drawSpec,
  emptyComposition,
  serialize,
  validate,
} from './composition'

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

describe('serializer', () => {
  it('round-trips byte-stably with no renderer fields', () => {
    const s = serialize(three())
    expect(serialize(deserialize(s))).toBe(s)
    expect(s).not.toMatch(/konva|attrs|className|scaleX|offset/i)
  })
  it('rejects duplicates, >30 layers, gaps, non-finite and invisible placements', () => {
    const c = three()
    expect(validate({ ...c, items: [...c.items, { ...at(c, 0), zIndex: 3 }] })).toContain('duplicate:a')
    let big = emptyComposition()
    for (let i = 0; i < 40; i++) big = addLayer(big, `id${i}`)
    expect(big.items).toHaveLength(MAX_LAYERS)
    expect(validate({ ...c, items: [{ ...at(c, 0), zIndex: 2 }] })).toContain('zIndex-gap:a')
    expect(validate({ ...c, items: [{ ...at(c, 0), width: NaN }] }).join()).toContain('non-finite')
    expect(validate({ ...c, items: [{ ...at(c, 0), centerX: 3 }] })).toContain('not-visible:a')
    expect(validate({ ...c, items: [{ ...at(c, 0), height: 0 }] })).toContain('non-positive-size:a')
  })
  it('duplicate picks are no-ops', () => {
    const c = three()
    expect(addLayer(c, 'a')).toBe(c)
  })
})

describe('drawSpec', () => {
  it('contains an image in the box and centers it', () => {
    const p = at(three())
    const d = drawSpec(p, { width: 1024, height: 1536 }, 800, 1000)
    expect(d.drawW / d.drawH).toBeCloseTo(1024 / 1536, 9)
    expect(d.drawW).toBeLessThanOrEqual(p.width * 800 + 1e-9)
    expect(d.drawH).toBeLessThanOrEqual(p.height * 1000 + 1e-9)
    expect(d.cx).toBeCloseTo(400, 9)
  })
})

describe('validation edge cases', () => {
  it('flags unsupported schema versions and over-limit layer counts directly', () => {
    const c = three()
    expect(validate({ ...c, schemaVersion: 2 as never })).toContain('schemaVersion')
    const many = {
      ...c,
      items: Array.from({ length: MAX_LAYERS + 1 }, (_, i) => ({
        ...at(c),
        clothingId: `id${i}`,
        zIndex: i,
      })),
    }
    expect(validate(many)).toContain('too-many-layers')
  })
  it('serialize and deserialize refuse invalid compositions', () => {
    const bad = { ...three(), items: [{ ...at(three()), width: -1 }] }
    expect(() => serialize(bad)).toThrow(/invalid composition/)
    expect(() => deserialize(JSON.stringify(bad))).toThrow(/invalid composition/)
  })
  it('serialize orders layers by zIndex regardless of array order', () => {
    const c = three()
    const shuffled = { ...c, items: [...c.items].reverse() }
    expect(serialize(shuffled)).toBe(serialize(c))
  })
})
