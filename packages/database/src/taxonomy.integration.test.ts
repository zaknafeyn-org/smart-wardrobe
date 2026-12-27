import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  DataError,
  activate,
  addEntry,
  createAppClient,
  createCategory,
  createSubcategory,
  deleteCategory,
  deleteEntry,
  deleteSubcategory,
  listDictionary,
  listTaxonomy,
  renameCategory,
  renameEntry,
  reorderCategories,
  reorderSubcategories,
  type AppClient,
} from './index'

const url = process.env.VITE_SUPABASE_URL!
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL })
beforeAll(() => db.connect())
afterAll(() => db.end())

async function member(tag: string) {
  const email = `${tag}-${randomUUID().slice(0, 8)}@example.test`
  await db.query('insert into public.allowlist (email_normalized) values ($1)', [email])
  const client = createAppClient(url, key)
  const { data, error } = await client.auth.signUp({ email, password: 'local-test-password-1' })
  expect(error).toBeNull()
  await activate(client)
  return { client, id: data.user!.id }
}
const code = async (p: Promise<unknown>) =>
  (await p.then(
    () => null,
    (e: unknown) => e,
  )) as DataError | null

describe('taxonomy over real Auth + REST', () => {
  it('seeds exactly once, with counts, and isolates owners', async () => {
    const a = await member('tax-a')
    const b = await member('tax-b')
    const [ta, tb] = [await listTaxonomy(a.client), await listTaxonomy(b.client)]
    expect(ta).toHaveLength(10)
    expect(ta.flatMap((c) => c.children)).toHaveLength(41)
    expect(ta.map((c) => c.rank)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(new Set([...ta, ...tb].map((c) => c.id)).size).toBe(20) // nobody shares rows
    await activate(a.client) // replay never reseeds
    expect(await listTaxonomy(a.client)).toHaveLength(10)
  })

  it('creates, renames, rejects duplicates, reorders and rejects stale orders', async () => {
    const { client, id } = await member('tax-edit')
    await createCategory(client, id, 'Capes')
    expect((await code(createCategory(client, id, 'CAPES')))?.code).toBe('duplicate_name')
    expect((await code(createCategory(client, id, '   ')))?.code).toBe('invalid_name')
    const tax = await listTaxonomy(client)
    const capes = tax.find((c) => c.label === 'Capes')!
    expect(capes.rank).toBe(10)
    await renameCategory(client, capes.id, 'Ponchos')
    await createSubcategory(client, id, capes.id, 'Hooded')
    expect((await code(createSubcategory(client, id, capes.id, 'hooded')))?.code).toBe('duplicate_name')

    const ids = tax.map((c) => c.id).reverse()
    await reorderCategories(client, ids)
    expect((await listTaxonomy(client)).map((c) => c.id)).toEqual(ids)
    expect((await code(reorderCategories(client, ids.slice(1))))?.code).toBe('stale_order')
    expect((await listTaxonomy(client)).map((c) => c.id)).toEqual(ids) // unchanged

    const tops = (await listTaxonomy(client)).find((c) => c.seedKey === 'tops')!
    const kids = tops.children.map((c) => c.id).reverse()
    await reorderSubcategories(client, tops.id, kids)
    expect((await listTaxonomy(client)).find((c) => c.seedKey === 'tops')!.children.map((c) => c.id)).toEqual(
      kids,
    )
  })

  it('removal needs a destination when populated and moves active and archived together', async () => {
    const { client, id } = await member('tax-del')
    const tax = await listTaxonomy(client)
    const tops = tax.find((c) => c.seedKey === 'tops')!
    const bottoms = tax.find((c) => c.seedKey === 'bottoms')!
    const shirts = tops.children.find((c) => c.seedKey === 'shirts')!
    await db.query(
      'insert into public.clothing_items (owner, category_id, subcategory_id, archived_at) values ($1,$2,$3,null), ($1,$2,$3,now()), ($1,$2,null,null)',
      [id, tops.id, shirts.id],
    )
    expect((await listTaxonomy(client)).find((c) => c.id === tops.id)!.itemCount).toBe(3)

    expect((await code(deleteCategory(client, tops.id)))?.code).toBe('destination_required')
    expect((await code(deleteCategory(client, tops.id, { categoryId: tops.id })))?.code).toBe(
      'invalid_destination',
    )
    expect((await listTaxonomy(client)).some((c) => c.id === tops.id)).toBe(true)

    expect(await deleteCategory(client, tops.id, { categoryId: bottoms.id })).toBe(3)
    const rows = await db.query(
      'select category_id, subcategory_id, archived_at is not null as archived from public.clothing_items where owner = $1 order by archived',
      [id],
    )
    expect(rows.rows.every((r) => r.category_id === bottoms.id && r.subcategory_id === null)).toBe(true)
    expect(rows.rows.filter((r) => r.archived)).toHaveLength(1)
    expect((await listTaxonomy(client)).some((c) => c.id === tops.id)).toBe(false)

    const jeans = (await listTaxonomy(client))
      .find((c) => c.id === bottoms.id)!
      .children.find((c) => c.seedKey === 'jeans')!
    await db.query('update public.clothing_items set subcategory_id = $1 where owner = $2', [jeans.id, id])
    expect((await code(deleteSubcategory(client, jeans.id)))?.code).toBe('destination_required')
    expect(await deleteSubcategory(client, jeans.id, { categoryId: bottoms.id })).toBe(3) // parent-only placement
  })

  it("cannot see or change another owner's taxonomy, even by id", async () => {
    const a = await member('tax-iso-a')
    const b = await member('tax-iso-b')
    const bTops = (await listTaxonomy(b.client)).find((c) => c.seedKey === 'tops')!
    expect(await code(renameCategory(a.client, bTops.id, 'Mine now'))).toBeNull() // RLS: zero rows, no error
    expect((await listTaxonomy(b.client)).find((c) => c.id === bTops.id)!.label).toBeNull()
    expect((await code(deleteCategory(a.client, bTops.id)))?.code).toBe('not_found')
    expect((await code(createSubcategory(a.client, a.id, bTops.id, 'Sneaky')))?.code).toBeDefined()
    expect((await listTaxonomy(b.client)).find((c) => c.id === bTops.id)!.children).toHaveLength(5)
  })
})

describe('dictionaries over real Auth + REST', () => {
  it.each(['tags', 'locations', 'colors'] as const)(
    '%s: add, normalize-unique, rename, delete, isolate',
    async (kind) => {
      const a = await member(`dict-${kind}`)
      const b = await member(`dict-${kind}-b`)
      await addEntry(
        a.client as AppClient,
        kind,
        a.id,
        'Summer  Linen',
        kind === 'colors' ? '#aabbcc' : undefined,
      )
      expect((await code(addEntry(a.client, kind, a.id, 'summer linen')))?.code).toBe('duplicate_name')
      await addEntry(b.client, kind, b.id, 'summer linen') // same name for another owner is fine
      const [entry] = await listDictionary(a.client, kind)
      expect(entry!.label).toBe('Summer  Linen')
      await renameEntry(a.client, kind, entry!.id, 'Winter Wool', kind === 'colors' ? '#112233' : undefined)
      const [renamed] = await listDictionary(a.client, kind)
      expect(renamed).toMatchObject({ id: entry!.id, label: 'Winter Wool' })
      expect(await listDictionary(b.client, kind)).toHaveLength(1)
      await deleteEntry(b.client, kind, entry!.id) // not B's: no effect
      expect(await listDictionary(a.client, kind)).toHaveLength(1)
      await deleteEntry(a.client, kind, entry!.id)
      expect(await listDictionary(a.client, kind)).toHaveLength(0)
    },
  )
  it('rejects a malformed color hex', async () => {
    const a = await member('dict-hex')
    expect((await code(addEntry(a.client, 'colors', a.id, 'Teal', 'teal')))?.code).toBe('invalid_name')
    await addEntry(a.client, 'colors', a.id, 'Teal', '#008080')
  })
})
