import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { strToU8, zipSync } from 'fflate'
import { makePng, newMember, signIn, userId, withDb } from './helpers'

const sprite = (rgb: [number, number, number], w = 160, h = 200) =>
  makePng(w, h, (x, y) =>
    x > w / 4 && x < (w * 3) / 4 && y > h / 4 && y < (h * 3) / 4 ? [...rgb, 255] : [0, 0, 0, 0],
  )
const example = readFileSync(new URL('../../../examples/manifest.csv', import.meta.url), 'utf8')

/** The included example (three rows) plus the cases a real file has: a missing image, a new category, a copy. */
function archive(extra: string[] = [], files: Record<string, Uint8Array> = {}): Buffer {
  const manifest =
    example.trimEnd() +
    '\n' +
    [
      'images/missing.png,Lost shirt,Tops,,,,,,,,,',
      'images/hat.png,Beret,Hats,Berets,winter,,,,,,,',
      'images/shirt-copy.png,Same shirt,Tops,,,,,,,,,',
      ...extra,
    ].join('\n') +
    '\n'
  const data = zipSync({
    'manifest.csv': strToU8(manifest),
    'images/white-shirt.png': sprite([240, 240, 240]),
    'images/blue-jeans.png': sprite([40, 80, 200]),
    'images/sneakers.png': sprite([30, 30, 30], 220, 120),
    'images/hat.png': sprite([200, 60, 60], 150, 150),
    'images/shirt-copy.png': sprite([240, 240, 240]),
    'images/unused.png': sprite([1, 2, 3]),
    ...files,
  })
  return Buffer.from(data)
}
const pick = (page: Page, buf: Buffer) =>
  page
    .getByTestId('import-file')
    .setInputFiles({ name: 'wardrobe.zip', mimeType: 'application/zip', buffer: buf })
async function openImport(page: Page, tag: string) {
  const who = await newMember(tag)
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  await page.goto('/profile/import')
  await expect(page.getByRole('heading', { name: 'Import garments' })).toBeVisible()
  return { who, owner: await userId(who.email) }
}
const itemsOf = (owner: string) =>
  withDb(
    async (db) =>
      (
        await db.query(
          `select i.name, i.size, i.brand, i.notes, i.favorite, i.seasons, (select coalesce(array_agg(cc.palette_key order by cc.palette_key), '{}') from public.clothing_colors cc where cc.item_id = i.id and cc.palette_key is not null) as palette_keys, c.seed_key as cat, s.seed_key as sub,
                  (select l.label from public.locations l where l.id = i.location_id) as location,
                  (select coalesce(array_agg(t.label order by t.label), '{}') from public.clothing_tags it join public.tags t on t.id = it.tag_id where it.item_id = i.id) as tags
           from public.clothing_items i join public.categories c on c.id = i.category_id left join public.subcategories s on s.id = i.subcategory_id
           where i.owner = $1 order by i.name`,
          [owner],
        )
      ).rows,
  )

test('the included example plus real-world cases: dry run, approvals, duplicates, import, errors.csv', async ({
  page,
  browserName,
}) => {
  test.setTimeout(180_000)
  const { owner } = await openImport(page, 'import')
  await pick(page, archive())
  await expect(page.getByTestId('import-review')).toBeVisible({ timeout: 60_000 })

  // dry run: nothing has been written
  expect(await itemsOf(owner)).toHaveLength(0)
  await expect(page.getByTestId('import-summary')).toContainText('4 of 6 garments are ready')
  await expect(page.getByTestId('import-invalid')).toContainText('Row 5')
  await expect(page.getByTestId('import-invalid')).toContainText('not in the archive')
  await expect(page.getByTestId('import-warnings')).toContainText('images/unused.png')
  await expect(page.getByTestId('import-duplicates')).toContainText('Row 7')
  await expect(page.getByTestId('import-duplicates')).toContainText('identical to the file of an earlier row')
  await expect(page.getByTestId('import-quota')).toContainText('Importing 4 garments')

  // approvals: everything except the new category "Hats" (and so its subcategory)
  const needs = page.getByTestId('import-needs')
  await expect(needs).toContainText('Hats')
  await needs.getByRole('button', { name: 'Approve all' }).click()
  await needs.getByRole('checkbox', { name: /Category: Hats/ }).uncheck()
  await needs.getByRole('checkbox', { name: /Subcategory: Berets/ }).uncheck()

  // a duplicate is skipped by default; keeping it is a choice
  await expect(page.getByTestId('import-dup-7')).toHaveValue('skip')

  // concurrency and one transient failure: the second upload request is refused once
  let inflight = 0
  let peak = 0
  let calls = 0
  await page.route('**/functions/v1/upload-image', async (route) => {
    calls++
    if (calls === 2) return route.fulfill({ status: 500, body: '{}' })
    // WebKit cannot re-send a multipart body through route.fetch(), so only Chromium measures the concurrency
    if (browserName !== 'chromium') return route.continue()
    inflight++
    peak = Math.max(peak, inflight)
    try {
      await new Promise((r) => setTimeout(r, 150))
      const res = await route.fetch()
      await route.fulfill({ response: res })
    } finally {
      inflight--
    }
  })
  await page.getByTestId('import-start').click()
  await expect(page.getByTestId('import-retry')).toBeVisible({ timeout: 120_000 })
  if (browserName === 'chromium') {
    expect(peak).toBeLessThanOrEqual(3)
    expect(peak).toBeGreaterThanOrEqual(2)
  }
  await expect(page.getByTestId('import-result')).toContainText('2 imported, 1 failed, 2 skipped')
  await expect(page.getByTestId('import-row-5')).toHaveAttribute('data-status', 'invalid')
  await expect(page.getByTestId('import-row-6')).toHaveAttribute('data-status', 'skipped')
  await expect(page.getByTestId('import-row-6')).toContainText('a new label was not approved')
  await expect(page.getByTestId('import-row-7')).toHaveAttribute('data-status', 'skipped')

  // retry only the failed row, with the same operation key: no second copy appears
  await page.unroute('**/functions/v1/upload-image')
  await page.getByTestId('import-retry').click()
  await expect(page.getByTestId('import-result')).toContainText('3 imported, 0 failed, 2 skipped', {
    timeout: 120_000,
  })
  const items = await itemsOf(owner)
  expect(items.map((i) => i.name)).toEqual(['Blue jeans', 'Sneakers', 'White shirt'])
  const shirt = items.find((i) => i.name === 'White shirt')!
  expect(shirt).toMatchObject({
    size: 'M',
    brand: 'Zara',
    notes: 'Light, cotton',
    favorite: true,
    cat: 'tops',
    sub: 'shirts',
    location: 'Home',
    tags: ['casual', 'office'],
  })
  expect(shirt.seasons).toEqual(['spring', 'summer'])
  expect(shirt.palette_keys).toEqual(['white'])
  expect(items.find((i) => i.name === 'Blue jeans')!.seasons).toHaveLength(4)
  expect(items.find((i) => i.name === 'Blue jeans')!.size).toBe('32')
  const cats = await withDb(
    async (db) =>
      (await db.query(`select 1 from public.categories where owner = $1 and label ilike 'hats'`, [owner]))
        .rows,
  )
  expect(cats).toHaveLength(0) // declined, so never created

  // errors.csv: what did not import and why, nothing else
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('import-errors').click()])
  expect(dl.suggestedFilename()).toBe('errors.csv')
  const csv = readFileSync((await dl.path())!, 'utf8').split('\n')
  expect(csv[0]).toBe('row,image,field,code,message')
  expect(csv.some((l) => l.startsWith('5,images/missing.png,image,image_missing,'))).toBe(true)
  expect(csv.some((l) => l.startsWith('6,images/hat.png,,declined,'))).toBe(true)
  expect(csv.some((l) => l.startsWith('7,images/shirt-copy.png,,skipped_duplicate,'))).toBe(true)
  expect(csv.filter((l) => l).length).toBe(4)

  // the garments are in the wardrobe grid
  await page.getByRole('link', { name: 'View clothes' }).click()
  await expect(page.getByRole('button', { name: /^Open White shirt/ })).toBeVisible()
})

test('a refused archive writes nothing and says why; a limit stops the rest and keeps them retryable', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const { owner } = await openImport(page, 'import-limit')
  await pick(
    page,
    Buffer.from(
      zipSync({ 'manifest.csv': strToU8('image,category\na.png,Tops\n'), '../evil.png': sprite([1, 1, 1]) }),
    ),
  )
  await expect(page.getByTestId('import-refused')).toContainText('path that is not allowed')
  await pick(page, Buffer.from(zipSync({ 'images/a.png': sprite([1, 1, 1]) })))
  await expect(page.getByTestId('import-refused')).toContainText('no manifest.csv')
  expect(await itemsOf(owner)).toHaveLength(0)

  // room for two items only
  await withDb((db) => db.query('update public.user_quotas set max_items = 2 where user_id = $1', [owner]))
  const manifest =
    'image,name,category\n' +
    ['a', 'b', 'c', 'd'].map((n) => `images/${n}.png,Item ${n},Tops`).join('\n') +
    '\n'
  await pick(
    page,
    Buffer.from(
      zipSync({
        'manifest.csv': strToU8(manifest),
        'images/a.png': sprite([10, 10, 10]),
        'images/b.png': sprite([20, 20, 20]),
        'images/c.png': sprite([30, 30, 30]),
        'images/d.png': sprite([40, 40, 40]),
      }),
    ),
  )
  await expect(page.getByTestId('import-quota')).toContainText('You can still add 2 garments')
  await expect(page.getByTestId('import-quota')).toContainText('more than you have room for')
  await page.getByTestId('import-start').click()
  await expect(page.getByTestId('import-retry')).toBeVisible({ timeout: 120_000 })
  await expect(page.getByTestId('import-result')).toContainText('2 imported, 2 failed')
  await expect(page.getByTestId('import-progress')).toContainText('item limit reached')
  expect(await itemsOf(owner)).toHaveLength(2)

  // after more room, only the two failed rows are tried again
  await withDb((db) => db.query('update public.user_quotas set max_items = 10 where user_id = $1', [owner]))
  await page.getByTestId('import-retry').click()
  await expect(page.getByTestId('import-result')).toContainText('4 imported, 0 failed', { timeout: 120_000 })
  expect(await itemsOf(owner)).toHaveLength(4)
})

test('nine rows never run more than three uploads at once', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'route.fetch() cannot re-send a multipart body in WebKit')
  test.setTimeout(180_000)
  const { owner } = await openImport(page, 'import-pool')
  const names = Array.from({ length: 9 }, (_, i) => `n${i}`)
  const manifest =
    'image,name,category\n' + names.map((n) => `images/${n}.png,Item ${n},Tops`).join('\n') + '\n'
  const files = Object.fromEntries(names.map((n, i) => [`images/${n}.png`, sprite([20 + i * 20, 90, 30])]))
  await pick(page, Buffer.from(zipSync({ 'manifest.csv': strToU8(manifest), ...files })))
  await expect(page.getByTestId('import-review')).toBeVisible({ timeout: 60_000 })
  let inflight = 0
  let peak = 0
  await page.route('**/functions/v1/upload-image', async (route) => {
    inflight++
    peak = Math.max(peak, inflight)
    try {
      await new Promise((r) => setTimeout(r, 400))
      await route.fulfill({ response: await route.fetch() })
    } finally {
      inflight--
    }
  })
  await page.getByTestId('import-start').click()
  await expect(page.getByTestId('import-result')).toContainText('9 imported, 0 failed', { timeout: 120_000 })
  expect(peak).toBe(3)
  expect(await itemsOf(owner)).toHaveLength(9)
})
