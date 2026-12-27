import { randomUUID } from 'node:crypto'
import { addLayer, emptyComposition } from '@smart-wardrobe/domain'
import { afterAll, describe, expect, it } from 'vitest'
import { EMPTY_META, readWardrobe, saveDraft } from './index'
import { member, pool } from './upload/harness'

afterAll(() => pool.end())
const place = { centerX: 0.5, centerY: 0.5, width: 0.4, height: 0.4, rotation: 0, flipX: false }

describe('reading a wardrobe for export', () => {
  it('returns the member own data only: garments active and archived, dictionaries, both outfit versions', async () => {
    const a = await member('export-a')
    const b = await member('export-b')
    const g = async (m: Awaited<ReturnType<typeof member>>, name: string) => {
      const id = randomUUID()
      await pool.query(
        'insert into public.clothing_items (id, owner, category_id, subcategory_id, name) values ($1, $2, $3, $4, $5)',
        [id, m.id, m.category, m.subcategory, name],
      )
      return id
    }
    const shirt = await g(a, 'Shirt')
    const coat = await g(a, 'Old coat')
    await g(b, 'Someone else')
    await pool.query("insert into public.tags (owner, label) values ($1, 'office')", [a.id])

    const draft = async (id: string, ids: string[], title: string) =>
      saveDraft(a.client, {
        id,
        op: randomUUID(),
        expected: 0,
        composition: ids.reduce((c, x) => addLayer(c, x, place), emptyComposition()),
        meta: { ...EMPTY_META, title },
      })
    const published = randomUUID()
    const draftOnly = randomUUID()
    await draft(published, [shirt, coat], 'Published look')
    await draft(draftOnly, [shirt], 'Just a draft')
    await pool.query(
      "update public.outfit_versions set kind = 'published', published_at = now() where outfit = $1",
      [published],
    )

    // archived last: an archived garment cannot be placed, but it may stay in what already holds it
    await pool.query('update public.clothing_items set archived_at = now() where id = $1', [coat])
    const w = await readWardrobe(a.client)
    expect(w.items.map((i) => [i.name, i.archivedAt !== null]).sort()).toEqual([
      ['Old coat', true],
      ['Shirt', false],
    ])
    expect(w.tags.map((t) => t.label)).toEqual(['office'])
    expect(w.taxonomy.length).toBeGreaterThan(3)
    expect(w.settings).toMatchObject({ batchSize: expect.any(Number), columnsPhone: expect.any(Number) })
    const by = new Map(w.outfits.map((o) => [o.id, o]))
    expect(w.outfits).toHaveLength(2)
    expect(by.get(published)!.published!.composition.items.map((p) => p.clothingId)).toEqual([shirt, coat])
    expect(by.get(published)!.draft).toBeNull()
    expect(by.get(draftOnly)!.published).toBeNull()
    expect(by.get(draftOnly)!.draft!.meta.title).toBe('Just a draft')
    expect(JSON.stringify(w)).not.toContain('Someone else')
    expect(w.assets.size).toBe(0) // these fixtures have no images
  })
})
