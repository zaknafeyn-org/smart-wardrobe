import { expect, test, type Page } from '@playwright/test'
import { makePng, newMember, signIn, userId, withDb } from './helpers'

const png = (seed: number) =>
  makePng(60, 80, (x, y) => [(x * 4 + seed * 40) % 256, (y * 3) % 256, seed * 30, 255])
const files = (page: Page, list: { name: string; buffer: Buffer }[]) =>
  page.getByTestId('review-files').setInputFiles(list.map((f) => ({ ...f, mimeType: 'image/png' })))
const rows = (page: Page) => page.getByTestId('review-rows').locator('li')
const itemsOf = (owner: string) =>
  withDb(
    async (db) =>
      (
        await db.query(
          `select i.name, i.brand, c.seed_key cat, i.revision,
             (select array_agg(t.label order by t.label) from public.clothing_tags ct join public.tags t on t.id = ct.tag_id where ct.item_id = i.id) tags
           from public.clothing_items i join public.categories c on c.id = i.category_id where i.owner = $1 order by i.name`,
          [owner],
        )
      ).rows,
  )

async function start(tag: string) {
  const who = await newMember(tag)
  return { who, owner: '' }
}
async function open(page: Page, tag: string) {
  const who = await start(tag).then((s) => s.who)
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  const owner = await userId(who.email)
  await page.goto('/clothes/review')
  return { who, owner }
}

test('reviews several files: duplicates are flagged, rows are edited independently, skipped rows are never sent', async ({
  page,
}) => {
  const { owner } = await open(page, 'rv-dup')
  // an image the owner already has
  await page.goto('/clothes/new')
  await page
    .getByTestId('file-input')
    .setInputFiles({ name: 'old.png', mimeType: 'image/png', buffer: png(1) })
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Tops' })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('heading', { name: /added|done/i }).first()).toBeVisible()
  await page.goto('/clothes/review')

  await files(page, [
    { name: 'again.png', buffer: png(1) }, // already uploaded
    { name: 'b.png', buffer: png(2) },
    { name: 'b-copy.png', buffer: png(2) }, // same bytes as b.png
    { name: 'c.png', buffer: png(3) },
  ])
  await expect(rows(page)).toHaveCount(4)
  await expect(rows(page).filter({ hasText: 'again.png' }).getByTestId('duplicate')).toContainText(
    'already added',
  )
  await expect(rows(page).filter({ hasText: 'b-copy.png' }).getByTestId('duplicate')).toContainText(
    'earlier in this batch',
  )
  await expect(rows(page).filter({ hasText: 'b.png' }).getByTestId('duplicate')).toHaveCount(0)

  await rows(page).filter({ hasText: 'again.png' }).getByRole('checkbox').check()
  await rows(page).filter({ hasText: 'b-copy.png' }).getByRole('checkbox').check()
  await expect(page.getByRole('button', { name: 'Upload', exact: true })).toBeDisabled() // no category anywhere yet
  await page.getByLabel('Category for all').selectOption({ label: 'Tops' })
  await rows(page)
    .filter({ hasText: 'c.png' })
    .getByLabel(/^Category c\.png/)
    .selectOption({ label: 'Bottoms' })
  await rows(page)
    .filter({ hasText: 'c.png' })
    .getByLabel(/^Name \(optional\) c\.png/)
    .fill('Blue jeans')
  await rows(page)
    .filter({ hasText: 'b.png' })
    .first()
    .getByLabel(/^Name \(optional\) b\.png/)
    .fill('Grey tee')
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByTestId('review-summary')).toContainText('2 added', { timeout: 30_000 })
  await expect(page.getByTestId('review-summary')).toContainText('2 skipped')

  const items = await itemsOf(owner)
  expect(items.filter((i) => i.name).map((i) => [i.name, i.cat])).toEqual([
    ['Blue jeans', 'bottoms'],
    ['Grey tee', 'tops'],
  ])
  expect(items).toHaveLength(3)
  const stored = await withDb(
    async (db) =>
      (await db.query('select count(*)::int n from public.image_assets where owner = $1', [owner])).rows[0].n,
  )
  expect(stored).toBe(3)
})

test('an unreadable file fails on its own row without using capacity, and the others still upload', async ({
  page,
}) => {
  const { owner } = await open(page, 'rv-bad')
  await files(page, [
    { name: 'broken.png', buffer: Buffer.from('definitely not an image') },
    { name: 'ok.png', buffer: png(4) },
  ])
  await expect(rows(page).filter({ hasText: 'broken.png' }).getByRole('alert')).toContainText(
    'could not be read',
  )
  await page.getByLabel('Category for all').selectOption({ label: 'Tops' })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByTestId('review-summary')).toContainText('1 added', { timeout: 30_000 })
  await expect(page.getByTestId('review-summary')).toContainText('1 failed')
  expect(await itemsOf(owner)).toHaveLength(1)
  const res = await withDb(
    async (db) =>
      (await db.query('select count(*)::int n from public.reservations where owner = $1', [owner])).rows[0].n,
  )
  expect(res).toBe(1)
})

test("suggestions come from the owner's own garments and are saved with the new item", async ({
  page,
  browser,
}) => {
  const { owner } = await open(page, 'rv-sug')
  const other = await newMember('rv-sug-other')
  const ctx = await browser.newContext()
  const op = await ctx.newPage()
  await signIn(op, other) // activates the second member (a separate session)
  await expect(op.getByTestId('tabbar')).toBeVisible()
  await op.goto('/clothes/review') // first visit seeds the member's categories
  await expect(op.getByLabel('Category for all').getByRole('option', { name: 'Tops' })).toBeAttached()
  await ctx.close()
  await expect(page.getByLabel('Category for all').getByRole('option', { name: 'Tops' })).toBeAttached()
  await withDb(async (db) => {
    for (const [o, brand, label] of [
      [owner, 'Acme', 'Work'],
      [owner, 'Acme', 'Work'],
      [owner, 'Zed', 'Party'],
    ] as const) {
      const cat = (
        await db.query("select id from public.categories where owner = $1 and seed_key = 'tops'", [o])
      ).rows[0].id
      await db.query('insert into public.tags (owner, label) values ($1, $2) on conflict do nothing', [
        o,
        label,
      ])
      const tag = (await db.query('select id from public.tags where owner = $1 and label = $2', [o, label]))
        .rows[0].id
      const item = (
        await db.query(
          'insert into public.clothing_items (owner, category_id, brand) values ($1, $2, $3) returning id',
          [o, cat, brand],
        )
      ).rows[0].id
      await db.query('insert into public.clothing_tags (owner, item_id, tag_id) values ($1, $2, $3)', [
        o,
        item,
        tag,
      ])
    }
    // another member's brand must never be suggested
    const oo = await userId(other.email)
    const cat = (
      await db.query("select id from public.categories where owner = $1 and seed_key = 'tops'", [oo])
    ).rows[0].id
    await db.query(
      "insert into public.clothing_items (owner, category_id, brand) values ($1, $2, 'Secret')",
      [oo, cat],
    )
  })
  await page.goto('/clothes/review')
  await expect(page.getByLabel('Category for all').getByRole('option', { name: 'Tops' })).toBeAttached()
  await files(page, [{ name: 'new.png', buffer: png(5) }])
  await page.getByLabel('Category for all').selectOption({ label: 'Tops' })
  const row = rows(page).first()
  const sug = row.getByTestId('suggestions')
  await expect(sug.getByRole('button', { name: 'Acme' })).toBeVisible()
  await expect(sug.getByRole('button', { name: 'Zed' })).toBeVisible()
  await expect(sug.getByRole('button', { name: 'Secret' })).toHaveCount(0)
  await sug.getByRole('button', { name: 'Work' }).click()
  await sug.getByRole('button', { name: 'Acme' }).click()
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByTestId('review-summary')).toContainText('1 added', { timeout: 30_000 })
  const items = (await itemsOf(owner)).filter((i) => i.revision > 1)
  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({ brand: 'Acme', tags: ['Work'] })
})

test('a batch beyond the per-minute limit pauses, then resumes with the same keys and creates exactly one item per file', async ({
  page,
}) => {
  await page.clock.install()
  const { owner } = await open(page, 'rv-rate')
  // fill the rate window with 30 inert reservations
  await withDb(async (db) =>
    db.query(
      `insert into public.reservations (owner, operation_key, state, reserved_items, personal_bytes, physical_bytes, main_bytes, thumb_bytes, main_key, thumb_key, expires_at)
       select $1::uuid, gen_random_uuid(), 'released', 0, 0, 2, 1, 1, 'fill/' || $1::uuid::text || '/' || g || '/m', 'fill/' || $1::uuid::text || '/' || g || '/t', now() + interval '1 hour' from generate_series(1, 30) g`,
      [owner],
    ),
  )
  await files(page, [
    { name: 'r1.png', buffer: png(6) },
    { name: 'r2.png', buffer: png(7) },
  ])
  await page.getByLabel('Category for all').selectOption({ label: 'Tops' })
  await expect(rows(page).first()).toHaveAttribute('data-status', 'ready', { timeout: 30_000 })
  await expect(rows(page).nth(1)).toHaveAttribute('data-status', 'ready')
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByTestId('review-paused')).toBeVisible()
  expect(await itemsOf(owner)).toHaveLength(0)
  // the window frees up; the page's clock moves past the pause
  await withDb(async (db) =>
    db.query("update public.reservations set created_at = now() - interval '5 minutes' where owner = $1", [
      owner,
    ]),
  )
  await page.clock.runFor(20_000)
  await expect(page.getByTestId('review-summary')).toContainText('2 added', { timeout: 30_000 })
  expect(await itemsOf(owner)).toHaveLength(2)
})

test('a reached item limit stops the batch: finished rows stay, unsent rows stay ready, nothing more is created', async ({
  page,
}) => {
  const { owner } = await open(page, 'rv-limit')
  await withDb(async (db) =>
    db.query('update public.user_quotas set max_items = 1 where user_id = $1', [owner]),
  )
  await files(page, [
    { name: 'l1.png', buffer: png(8) },
    { name: 'l2.png', buffer: png(9) },
    { name: 'l3.png', buffer: png(10) },
  ])
  await page.getByLabel('Category for all').selectOption({ label: 'Tops' })
  await expect(rows(page).nth(2)).toHaveAttribute('data-status', 'ready', { timeout: 30_000 })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'The upload stopped' })).toContainText(
    'item limit',
    {
      timeout: 30_000,
    },
  )
  await expect(page.getByTestId('review-summary')).toContainText('1 added')
  await expect(page.getByTestId('review-summary')).toContainText('1 failed')
  await expect(page.getByTestId('review-summary')).toContainText('1 waiting')
  await expect(rows(page).nth(2)).toHaveAttribute('data-status', 'ready')
  expect(await itemsOf(owner)).toHaveLength(1)
})
