import { randomUUID } from 'node:crypto'
import { addLayer, emptyComposition, serialize, type Composition } from '@smart-wardrobe/domain'
import { afterAll, describe, expect, it } from 'vitest'
import {
  EMPTY_META,
  deleteOutfit,
  discardDraft,
  getOutfit,
  listOutfits,
  saveDraft,
  type OutfitCursor,
} from './index'
import { member, pool } from './upload/harness'

afterAll(() => pool.end())

async function garments(owner: string, category: string, n: number): Promise<string[]> {
  const { rows } = await pool.query(
    `insert into public.clothing_items (owner, category_id, name)
     select $1::uuid, $2::uuid, 'G' || g from generate_series(1, $3) g returning id`,
    [owner, category, n],
  )
  return rows.map((r) => r.id as string)
}
/** Awkward doubles on purpose: a lossy round trip would change these digits. */
const look = (ids: string[]): Composition =>
  ids.reduce(
    (c, id, i) =>
      addLayer(c, id, {
        centerX: 0.1 + 0.2 + i / 1e9,
        centerY: 1 / 3,
        width: 0.5,
        height: 0.4999999999999999,
        rotation: -179.99999999999997 + i,
        flipX: i % 2 === 0,
      }),
    emptyComposition(),
  )

describe('drafts through the real API', () => {
  it('a composition survives save and load byte for byte', async () => {
    const m = await member('of-rt')
    const ids = await garments(m.id, m.category, 5)
    const c = look(ids)
    const id = randomUUID()
    const rev = await saveDraft(m.client, {
      id,
      op: randomUUID(),
      expected: 0,
      composition: c,
      meta: { ...EMPTY_META, title: 'Look', seasons: ['summer'] },
    })
    expect(rev).toBe(1)
    const got = await getOutfit(m.client, id)
    expect(got!.revision).toBe(1)
    expect(serialize(got!.draft!.composition)).toBe(serialize(c))
    expect(got!.draft!.meta).toMatchObject({ title: 'Look', seasons: ['summer'], favorite: false })
    expect(got!.published).toBeNull()
  })

  it('a retry of a lost response returns the first answer; a stale writer is refused', async () => {
    const m = await member('of-op')
    const ids = await garments(m.id, m.category, 2)
    const id = randomUUID()
    const op = randomUUID()
    const save = (expected: number, o = op) =>
      saveDraft(m.client, { id, op: o, expected, composition: look(ids), meta: EMPTY_META })
    expect(await save(0)).toBe(1)
    expect(await save(0)).toBe(1) // the response was lost; the client tries again
    expect(await save(1, randomUUID())).toBe(2)
    await expect(save(1, randomUUID())).rejects.toMatchObject({ code: 'stale' })
    expect((await getOutfit(m.client, id))!.revision).toBe(2)
  })

  it('two tabs saving from the same revision: exactly one wins, the other is told', async () => {
    const m = await member('of-race')
    const ids = await garments(m.id, m.category, 3)
    const id = randomUUID()
    await saveDraft(m.client, {
      id,
      op: randomUUID(),
      expected: 0,
      composition: look(ids.slice(0, 1)),
      meta: EMPTY_META,
    })
    const a = saveDraft(m.client, {
      id,
      op: randomUUID(),
      expected: 1,
      composition: look(ids.slice(0, 2)),
      meta: EMPTY_META,
    })
    const b = saveDraft(m.client, {
      id,
      op: randomUUID(),
      expected: 1,
      composition: look(ids),
      meta: EMPTY_META,
    })
    const out = await Promise.allSettled([a, b])
    expect(out.filter((o) => o.status === 'fulfilled')).toHaveLength(1)
    const lost = out.find((o) => o.status === 'rejected') as PromiseRejectedResult
    expect(lost.reason).toMatchObject({ code: 'stale' })
    const final = await getOutfit(m.client, id)
    expect(final!.revision).toBe(2)
    expect([2, 3]).toContain(final!.draft!.composition.items.length)
  })

  it('a draft deleted elsewhere is not recreated by a late save', async () => {
    const m = await member('of-del')
    const ids = await garments(m.id, m.category, 1)
    const id = randomUUID()
    await saveDraft(m.client, { id, op: randomUUID(), expected: 0, composition: look(ids), meta: EMPTY_META })
    expect(await discardDraft(m.client, id, 1)).toBe(0)
    await expect(
      saveDraft(m.client, { id, op: randomUUID(), expected: 1, composition: look(ids), meta: EMPTY_META }),
    ).rejects.toMatchObject({ code: 'not_found' })
    expect(await getOutfit(m.client, id)).toBeNull()
  })

  it('walking every page equals one full query, ties included', async () => {
    const m = await member('of-page')
    const ids = await garments(m.id, m.category, 1)
    const made: string[] = []
    for (let i = 0; i < 30; i++) {
      const id = randomUUID()
      made.push(id)
      await saveDraft(m.client, {
        id,
        op: randomUUID(),
        expected: 0,
        composition: look(ids),
        meta: EMPTY_META,
      })
    }
    // force ties: several outfits share one timestamp
    await pool.query(
      "update public.outfit_versions set updated_at = timestamptz '2026-03-01 00:00:00.123456+00' where owner = $1 and outfit = any($2)",
      [m.id, made.slice(0, 12)],
    )
    const expected = (
      await pool.query(
        "select outfit from public.outfit_versions where owner = $1 and kind = 'draft' order by updated_at desc, outfit desc",
        [m.id],
      )
    ).rows.map((r) => r.outfit as string)
    for (const limit of [4, 10, 50]) {
      const seen: string[] = []
      let cursor: OutfitCursor | null = null
      for (let g = 0; g < 100; g++) {
        const page: Awaited<ReturnType<typeof listOutfits>> = await listOutfits(
          m.client,
          'drafts',
          null,
          cursor,
          limit,
        )
        seen.push(...page.items.map((i) => i.id))
        if (!page.next) break
        cursor = page.next
      }
      expect(seen).toEqual(expected)
    }
  })

  it('other members see none of it and cannot delete it', async () => {
    const a = await member('of-own-a')
    const b = await member('of-own-b')
    const ids = await garments(a.id, a.category, 1)
    const id = randomUUID()
    await saveDraft(a.client, { id, op: randomUUID(), expected: 0, composition: look(ids), meta: EMPTY_META })
    expect(await getOutfit(b.client, id)).toBeNull()
    expect((await listOutfits(b.client, 'drafts', null, null, 25)).items).toHaveLength(0)
    await expect(deleteOutfit(b.client, id, 1)).rejects.toMatchObject({ code: 'not_found' })
    await deleteOutfit(a.client, id, 1)
    expect(await getOutfit(a.client, id)).toBeNull()
  })
})
