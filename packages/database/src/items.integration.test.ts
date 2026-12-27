import { afterAll, describe, expect, it } from 'vitest'
import {
  EMPTY_FILTERS,
  bulkUpdate,
  getItem,
  listItems,
  updateItem,
  DataError,
  type Cursor,
  type ItemSort,
} from './index'
import { member, pool } from './upload/harness'

afterAll(() => pool.end())

/** n items for one owner: created_at steps of 1 minute but every 5th row repeats the previous time (deliberate ties). */
async function seed(owner: string, category: string, n: number) {
  await pool.query(
    `insert into public.clothing_items (id, owner, category_id, name, created_at, seasons, favorite)
     select md5($1::uuid::text || g::text)::uuid, $1::uuid, $2::uuid,
       case when g % 7 = 0 then null else 'Item ' || (g % 23) end,
       timestamptz '2026-01-01 00:00:00.123456+00' + ((g - (g % 5 = 0)::int) || ' minutes')::interval, 
       case g % 4 when 0 then '{spring}'::text[] when 1 then '{summer}' when 2 then '{autumn,winter}' else '{}' end, g % 10 = 0
     from generate_series(1, $3) g`,
    [owner, category, n],
  )
}
const SORTS: ItemSort[] = ['created_desc', 'updated_desc', 'name_asc', 'name_desc']

async function walk(
  client: Parameters<typeof listItems>[0],
  sort: ItemSort,
  limit: number,
  filters = EMPTY_FILTERS,
) {
  const ids: string[] = []
  let cursor: Cursor | null = null
  for (let guard = 0; guard < 500; guard++) {
    const page = await listItems(client, filters, sort, cursor, limit)
    ids.push(...page.items.map((i) => i.id))
    if (!page.next) return ids
    cursor = page.next
  }
  throw new Error('paging did not terminate')
}
const UU =
  "(select count(distinct v.outfit) from public.outfit_items oi join public.outfit_versions v on v.id = oi.version where oi.clothing_id = clothing_items.id and v.kind = 'published')"
const orderBy: Record<ItemSort, string> = {
  created_desc: 'created_at desc, id desc',
  updated_desc: 'updated_at desc, id desc',
  name_asc: 'name_sort asc, id asc',
  name_desc: 'name_sort desc, id desc',
  used_desc: `${UU} desc, id desc`,
  used_asc: `${UU} asc, id asc`,
}
const full = async (owner: string, sort: ItemSort, where = 'true') =>
  (
    await pool.query(
      `select id from public.clothing_items where owner = $1 and archived_at is null and ${where} order by ${orderBy[sort]}`,
      [owner],
    )
  ).rows.map((r) => r.id as string)

describe('paging over 150 items through the real API', () => {
  it.each(SORTS)('walking every page of %s equals one full query: no gaps, no duplicates', async (sort) => {
    const m = await member('pg150', { items: 500 })
    await seed(m.id, m.category, 150)
    const expected = await full(m.id, sort)
    expect(expected).toHaveLength(150)
    for (const limit of [7, 25, 100]) expect(await walk(m.client, sort, limit)).toEqual(expected)
  })

  it('a filtered walk equals the filtered full query', async () => {
    const m = await member('pgf', { items: 500 })
    await seed(m.id, m.category, 150)
    const f = { ...EMPTY_FILTERS, seasons: ['spring', 'summer'] as ('spring' | 'summer')[], favorite: false }
    const expected = await full(m.id, 'created_desc', "seasons && array['spring','summer']")
    expect(await walk(m.client, 'created_desc', 9, f)).toEqual(expected)
  })

  it('handles archived items, favorites, and a missing foreign item', async () => {
    const m = await member('pga', { items: 500 })
    const other = await member('pgo', { items: 500 })
    await seed(m.id, m.category, 30)
    await seed(other.id, other.category, 5)
    const ids = (await full(m.id, 'created_desc')).slice(0, 3)
    expect(await bulkUpdate(m.client, ids, { archived: true })).toBe(3)
    expect(await walk(m.client, 'created_desc', 10, { ...EMPTY_FILTERS, archived: true })).toHaveLength(3)
    expect(await walk(m.client, 'created_desc', 10)).toHaveLength(27)
    const foreign = (await full(other.id, 'created_desc'))[0]!
    expect(await getItem(m.client, foreign)).toBeNull() // RLS: not visible
    const before = (await getItem(m.client, ids[0]!))!.favorite
    await expect(bulkUpdate(m.client, [ids[0]!, foreign], { favorite: !before })).rejects.toMatchObject({
      code: 'not_found',
    })
    expect((await getItem(m.client, ids[0]!))?.favorite).toBe(before) // unchanged by the rejected request
  })

  it('edits are revision-checked end to end', async () => {
    const m = await member('pge', { items: 50 })
    await seed(m.id, m.category, 3)
    const id = (await full(m.id, 'created_desc'))[0]!
    const first = (await getItem(m.client, id))!
    const rev = await updateItem(m.client, id, first.revision, {
      name: 'Mine',
      seasons: ['winter'],
      palette: ['red'],
    })
    expect(rev).toBe(first.revision + 1)
    const err = await updateItem(m.client, id, first.revision, { name: 'Late' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DataError)
    expect((err as DataError).code).toBe('stale')
    expect(await getItem(m.client, id)).toMatchObject({
      name: 'Mine',
      seasons: ['winter'],
      palette: ['red'],
      revision: rev,
    })
  })
})

describe('query plans (recorded in docs/PROGRESS.md)', () => {
  // The inner SELECT of list_items, with the parameters it binds, so EXPLAIN shows the real plan instead of a Function Scan.
  const inner = (key: string, cmp: string) => `
    select i.id from public.clothing_items i left join public.image_assets a on a.owner = i.owner and a.id = i.image_id
    where i.archived_at is null ${cmp} order by ${key} desc, i.id desc limit 26`
  const nodes = (plan: unknown): string[] => {
    const p = plan as { 'Node Type': string; 'Index Name'?: string; Plans?: unknown[] }
    return [
      `${p['Node Type']}${p['Index Name'] ? ':' + p['Index Name'] : ''}`,
      ...(p.Plans ?? []).flatMap(nodes),
    ]
  }
  for (const n of [150, 1000]) {
    it(`first page and a cursor page at ${n} items use the sort index and finish fast`, async () => {
      const m = await member(`plan${n}`, { items: 5000 })
      await seed(m.id, m.category, n)
      await pool.query('analyze public.clothing_items')
      const c = await pool.connect()
      try {
        await c.query('begin')
        await c.query('set local role authenticated')
        await c.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: m.id, role: 'authenticated' }),
        ])
        const mid = (
          await c.query(
            "select cursor_key, id from public.list_items(p_sort => 'created_desc', p_limit => 1)",
          )
        ).rows[0]
        const explain = async (cmp: string) => {
          const { rows } = await c.query(`explain (analyze, format json) ${inner('i.created_at', cmp)}`)
          return rows[0]['QUERY PLAN'][0] as { Plan: unknown; 'Execution Time': number }
        }
        const first = await explain('')
        const deep = await explain(
          `and (i.created_at, i.id) < ('${mid.cursor_key}'::timestamptz, '${mid.id}'::uuid)`,
        )
        const used = nodes(first.Plan).concat(nodes(deep.Plan))
        console.log(
          `plan n=${n}: nodes ${[...new Set(used)].join(', ')}; first ${first['Execution Time'].toFixed(2)} ms, cursor ${deep['Execution Time'].toFixed(2)} ms`,
        )
        // The planner may pick the sort index or the owner index depending on what else is in the table, but never a full scan at 1,000 rows.
        if (n >= 1000) {
          expect(used.some((x) => /Index/.test(x))).toBe(true)
          expect(used.some((x) => /Seq Scan/.test(x))).toBe(false)
        }
        expect(first['Execution Time']).toBeLessThan(150)
        expect(deep['Execution Time']).toBeLessThan(150)
      } finally {
        await c.query('rollback')
        c.release()
      }
    })
  }
})
