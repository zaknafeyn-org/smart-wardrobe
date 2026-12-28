import { describe, expect, it } from 'vitest'
import type { Plan, PlanRow } from '@smart-wardrobe/transfer'
import { estimate, importable, neededNeeds, operationKey, pool } from './rows'

const row = (n: number, o: Partial<PlanRow> = {}): PlanRow =>
  ({ manifest: { row: n }, issues: [], duplicate: null, bytes: 100, ...o }) as unknown as PlanRow
const plan = (rows: PlanRow[], needs: Plan['needs'] = []): Plan => ({
  rows,
  invalid: [],
  needs,
  warnings: [],
})

describe('importable', () => {
  const p = plan([
    row(2),
    row(3, { issues: [{ field: 'image', code: 'image_missing' }] }),
    row(4, { duplicate: 'repeated_file' }),
    row(5),
  ])
  it('drops invalid rows and unresolved duplicates, which are skipped by default', () => {
    expect(importable(p, {}, new Set([5])).map((r) => r.manifest.row)).toEqual([2])
  })
  it('keeps a duplicate the member chose to keep', () => {
    expect(importable(p, { 4: 'keep', 5: 'keep' }, new Set([5])).map((r) => r.manifest.row)).toEqual([
      2, 4, 5,
    ])
    expect(importable(p, { 4: 'skip' }, new Set()).map((r) => r.manifest.row)).toEqual([2, 5])
  })
})

describe('neededNeeds', () => {
  it('lists only labels an importable row depends on', () => {
    const needs = [
      { key: 'a', kind: 'tag', label: 'a', rows: [2] },
      { key: 'b', kind: 'tag', label: 'b', rows: [3, 4] },
    ] as Plan['needs']
    expect(neededNeeds(plan([], needs), [row(2)]).map((n) => n.key)).toEqual(['a'])
  })
})

describe('estimate', () => {
  it('compares rows and source bytes with what is left', () => {
    const rows = [row(2, { bytes: 600 }), row(3, { bytes: 500 })]
    expect(estimate(rows, { itemsLeft: 5, bytesLeft: 1000 })).toEqual({
      items: 2,
      bytes: 1100,
      overItems: false,
      overBytes: true,
    })
    expect(estimate(rows, { itemsLeft: 1, bytesLeft: 2000 })).toMatchObject({
      overItems: true,
      overBytes: false,
    })
    expect(estimate(rows, null)).toMatchObject({ overItems: false, overBytes: false })
  })
})

describe('operationKey with background removal', () => {
  it('keeps the old key without removal, and a choice that changes the stored bytes is a different operation', async () => {
    const plain = await operationKey('s', 2, 'h')
    expect(await operationKey('s', 2, 'h', false)).toBe(plain)
    const cut = await operationKey('s', 2, 'h', true)
    expect(cut).not.toBe(plain)
    expect(await operationKey('s', 2, 'h', true)).toBe(cut) // a retry with the same choice replays the same operation
    const wide = await operationKey('s', 2, 'h', true, 60)
    expect(wide).not.toBe(cut) // another tolerance is another operation
    expect(await operationKey('s', 2, 'h', true, 60)).toBe(wide) // and a retry with the same one replays it
    expect(await operationKey('s', 2, 'h', true, 61)).not.toBe(wide)
    const open = await operationKey('s', 2, 'h', true, undefined, true)
    expect(open).not.toBe(cut)
    expect(await operationKey('s', 2, 'h', false, 60, true)).toBe(plain) // without removal the values do not matter
    expect(cut).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})

describe('operationKey', () => {
  it('is a stable v4-shaped uuid per salt, row and image', async () => {
    const a = await operationKey('s', 2, 'h')
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(await operationKey('s', 2, 'h')).toBe(a)
    expect(await operationKey('t', 2, 'h')).not.toBe(a)
    expect(await operationKey('s', 3, 'h')).not.toBe(a)
  })
})

describe('pool', () => {
  it('never runs more than the limit at once and runs everything', async () => {
    let live = 0
    let peak = 0
    const seen: number[] = []
    await pool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      live++
      peak = Math.max(peak, live)
      await new Promise((r) => setTimeout(r, 5))
      seen.push(n)
      live--
    })
    expect(peak).toBe(3)
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5, 6, 7])
    await pool([], 3, async () => {})
  })
})
