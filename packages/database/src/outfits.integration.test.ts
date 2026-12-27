import { randomUUID } from 'node:crypto'
import { addLayer, emptyComposition, serialize, type Composition } from '@smart-wardrobe/domain'
import { afterAll, describe, expect, it } from 'vitest'
import {
  EMPTY_META,
  deletionImpact,
  purgeItem,
  deleteOutfit,
  duplicateOutfit,
  discardDraft,
  getOutfit,
  listOutfits,
  listItems,
  EMPTY_FILTERS,
  type Cursor,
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

describe('outfit discovery through the real API', () => {
  const publish = (owner: string, outfit: string) =>
    pool.query(
      "update public.outfit_versions set kind = 'published', published_at = now() where owner = $1 and outfit = $2 and kind = 'draft'",
      [owner, outfit],
    )

  it('walking garments by usage equals one full query, counting published outfits only', async () => {
    const m = await member('of-use', { items: 500 })
    const ids = await garments(m.id, m.category, 40)
    const made: string[] = []
    // outfits over overlapping garments: some published, some left as drafts
    const sets = [ids.slice(0, 12), ids.slice(5, 20), ids.slice(10, 14), ids.slice(30, 40)]
    for (const set of sets) {
      const id = randomUUID()
      made.push(id)
      await saveDraft(m.client, {
        id,
        op: randomUUID(),
        expected: 0,
        composition: look(set),
        meta: EMPTY_META,
      })
    }
    for (const id of made.slice(0, 3)) await publish(m.id, id) // the last stays a draft
    for (const sort of ['used_desc', 'used_asc'] as const) {
      const dir = sort === 'used_desc' ? 'desc' : 'asc'
      const expected = (
        await pool.query(
          `select id from public.clothing_items where owner = $1 and archived_at is null
           order by (select count(distinct v.outfit) from public.outfit_items oi join public.outfit_versions v on v.id = oi.version
                     where oi.clothing_id = clothing_items.id and v.kind = 'published') ${dir}, id ${dir}`,
          [m.id],
        )
      ).rows.map((r) => r.id as string)
      for (const limit of [7, 25]) {
        const seen: string[] = []
        let cursor: Cursor | null = null
        for (let g = 0; g < 50; g++) {
          const page: Awaited<ReturnType<typeof listItems>> = await listItems(
            m.client,
            EMPTY_FILTERS,
            sort,
            cursor,
            limit,
          )
          seen.push(...page.items.map((i) => i.id))
          if (!page.next) break
          cursor = page.next
        }
        expect(seen).toEqual(expected)
      }
    }
    const unused = await listItems(m.client, { ...EMPTY_FILTERS, usage: 'unused' }, 'name_asc', null, 100)
    // garments 20..29 are in no publication; 30..39 only in the draft
    expect(unused.items.map((i) => i.id).sort()).toEqual(ids.slice(20, 40).sort())
    const used = await listItems(m.client, { ...EMPTY_FILTERS, usage: 'used' }, 'name_asc', null, 100)
    expect(used.items.map((i) => i.id).sort()).toEqual(ids.slice(0, 20).sort())
  })

  it('finds published outfits by garment, linked previews exclude drafts', async () => {
    const m = await member('of-find', { items: 50 })
    const ids = await garments(m.id, m.category, 4)
    const a = randomUUID()
    const b = randomUUID()
    await saveDraft(m.client, {
      id: a,
      op: randomUUID(),
      expected: 0,
      composition: look([ids[0]!, ids[1]!]),
      meta: { ...EMPTY_META, title: 'A' },
    })
    await saveDraft(m.client, {
      id: b,
      op: randomUUID(),
      expected: 0,
      composition: look([ids[0]!, ids[2]!]),
      meta: { ...EMPTY_META, title: 'B' },
    })
    await publish(m.id, a) // B stays a draft
    const withShirt = await listOutfits(m.client, 'published', null, null, 10, undefined, [ids[0]!])
    expect(withShirt.items.map((i) => i.title)).toEqual(['A'])
    expect(
      (await listOutfits(m.client, 'published', null, null, 10, undefined, [ids[2]!])).items,
    ).toHaveLength(0)
    expect(
      (await listOutfits(m.client, 'drafts', null, null, 10, undefined, [ids[2]!])).items.map((i) => i.title),
    ).toEqual(['B'])
    // any garment matches by default; 'all' needs them together in one publication
    const any = await listOutfits(m.client, 'published', null, null, 10, undefined, [ids[1]!, ids[2]!])
    expect(any.items.map((i) => i.title)).toEqual(['A'])
    const all = await listOutfits(m.client, 'published', null, null, 10, undefined, [ids[0]!, ids[2]!], 'all')
    expect(all.items).toHaveLength(0)
  })

  it('a copy is made once however often the request is sent, leaves out archived garments and is a draft', async () => {
    const m = await member('of-dup', { items: 50 })
    const ids = await garments(m.id, m.category, 3)
    const src = randomUUID()
    await saveDraft(m.client, {
      id: src,
      op: randomUUID(),
      expected: 0,
      composition: look(ids),
      meta: { ...EMPTY_META, title: 'Source' },
    })
    await publish(m.id, src)
    await pool.query('update public.clothing_items set archived_at = now() where id = $1', [ids[1]])
    const copy = randomUUID()
    const op = randomUUID()
    const r1 = await duplicateOutfit(m.client, src, copy, op)
    expect(r1).toEqual({ revision: 1, omitted: 1 })
    expect(await duplicateOutfit(m.client, src, copy, op)).toEqual({ revision: 1, omitted: 1 })
    // two overlapping requests with the same operation: one copy, both get the answer
    const copy2 = randomUUID()
    const op2 = randomUUID()
    const both = await Promise.all([
      duplicateOutfit(m.client, src, copy2, op2),
      duplicateOutfit(m.client, src, copy2, op2),
    ])
    expect(both[0]).toEqual(both[1])
    const got = await getOutfit(m.client, copy)
    expect(got!.published).toBeNull()
    expect(got!.draft!.composition.items.map((p) => p.clothingId)).toEqual([ids[0], ids[2]])
    expect(got!.draft!.composition.items.map((p) => p.zIndex)).toEqual([0, 1])
    const { rows } = await pool.query('select count(*)::int as n from public.outfits where owner = $1', [
      m.id,
    ])
    expect(rows[0].n).toBe(3)
    await pool.query('update public.clothing_items set archived_at = now() where owner = $1', [m.id])
    await expect(duplicateOutfit(m.client, src, randomUUID(), randomUUID())).rejects.toMatchObject({
      code: 'no_active_garments',
    })
  })
})

describe('permanent removal through the real API', () => {
  const publish = (owner: string, outfit: string) =>
    pool.query(
      "update public.outfit_versions set kind = 'published', published_at = now() where owner = $1 and outfit = $2 and kind = 'draft'",
      [owner, outfit],
    )
  const save = (c: Parameters<typeof saveDraft>[0], id: string, ids: string[], title: string, expected = 0) =>
    saveDraft(c, { id, op: randomUUID(), expected, composition: look(ids), meta: { ...EMPTY_META, title } })

  it('archive a dress used twice, then purge it: exactly the emptied outfit goes and the other keeps its layers', async () => {
    const m = await member('of-purge', { items: 50 })
    const [dress, shirt, shoes] = await garments(m.id, m.category, 3)
    const only = randomUUID()
    const both = randomUUID()
    await save(m.client, only, [dress!], 'Only the dress')
    await save(m.client, both, [shirt!, dress!, shoes!], 'Dress, shirt and shoes')
    await publish(m.id, only)
    await publish(m.id, both)
    await pool.query('update public.clothing_items set archived_at = now() where id = $1', [dress])

    const impact = await deletionImpact(m.client, dress!)
    expect(impact.item.archived).toBe(true)
    expect(Object.fromEntries(impact.outfits.map((o) => [o.id, o.outcome]))).toEqual({
      [only]: 'delete_outfit',
      [both]: 'remove_layers',
    })
    const res = await purgeItem(m.client, dress!, impact, randomUUID())
    expect(res.removedOutfits).toEqual([only])
    expect(res.changedOutfits).toEqual([both])
    expect(await getOutfit(m.client, only)).toBeNull()
    const kept = await getOutfit(m.client, both)
    expect(kept!.published!.composition.items.map((p) => [p.clothingId, p.zIndex])).toEqual([
      [shirt, 0],
      [shoes, 1],
    ])
    expect(kept!.revision).toBeGreaterThan(1)
  })

  it('stops when something changed after the preview, and says why', async () => {
    const m = await member('of-purge2', { items: 50 })
    const [dress, shirt] = await garments(m.id, m.category, 2)
    const id = randomUUID()
    await save(m.client, id, [dress!, shirt!], 'Look')
    await pool.query('update public.clothing_items set archived_at = now() where id = $1', [dress])
    const impact = await deletionImpact(m.client, dress!)
    await save(m.client, id, [dress!], 'Look', 1) // the draft changed meanwhile
    await expect(purgeItem(m.client, dress!, impact, randomUUID())).rejects.toMatchObject({
      code: 'impact_changed',
    })
    expect(await getOutfit(m.client, id)).not.toBeNull()
    await expect(purgeItem(m.client, shirt!, impact, randomUUID())).rejects.toMatchObject({
      code: 'not_archived',
    })
    const fresh = await deletionImpact(m.client, dress!)
    expect((await purgeItem(m.client, dress!, fresh, randomUUID())).removedOutfits).toEqual([id])
  })
})
