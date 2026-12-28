import { expect, test, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { makePng, newMember, signIn, userId, withDb } from './helpers'

/** A studio photo: plain white wall, dark garment, no alpha. */
const studio = () =>
  makePng(160, 200, (x, y) =>
    x > 40 && x < 120 && y > 40 && y < 160 ? [20, 40, 120, 255] : [255, 255, 255, 255],
  )
const clear = () =>
  makePng(160, 200, (x, y) => (x > 40 && x < 120 && y > 40 && y < 160 ? [30, 160, 90, 255] : [0, 0, 0, 0]))
const busy = () => {
  let s = 5
  return makePng(120, 160, () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    return [s & 255, (s >> 8) & 255, (s >> 16) & 255, 255]
  })
}
const zip = (): Buffer =>
  Buffer.from(
    zipSync({
      'manifest.csv': strToU8(
        'image,name,category,subcategory,seasons,tags,size,location,brand,colors,notes,favorite\n' +
          'images/wall.png,Wall shirt,Tops,,,,,,,,,\n' +
          'images/clear.png,Clear tee,Tops,,,,,,,,,\n' +
          'images/busy.png,Busy top,Tops,,,,,,,,,\n',
      ),
      'images/wall.png': studio(),
      'images/clear.png': clear(),
      'images/busy.png': busy(),
    }),
  )

async function openArchive(page: Page, tag: string) {
  const who = await newMember(tag)
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  await page.goto('/profile/import')
  await page
    .getByTestId('import-file')
    .setInputFiles({ name: 'photos.zip', mimeType: 'application/zip', buffer: zip() })
  await expect(page.getByTestId('import-background')).toBeVisible()
  return { owner: await userId(who.email) }
}
const alphaByName = (owner: string) =>
  withDb(async (db) =>
    Object.fromEntries(
      (
        await db.query(
          'select i.name, a.has_alpha from public.clothing_items i join public.image_assets a on a.id = i.image_id where i.owner = $1',
          [owner],
        )
      ).rows.map((r) => [r.name as string, r.has_alpha as boolean]),
    ),
  )
const rowOf = (page: Page, name: string) =>
  page.getByTestId('import-progress').locator('li', { hasText: name })

test('the review previews the removal on samples, the import cuts plain walls and says what happened per row', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const { owner } = await openArchive(page, 'imp-cut')
  const samples = page.getByTestId('import-samples').locator('li')
  await expect(samples).toHaveCount(3, { timeout: 30_000 })
  await expect(samples.filter({ hasText: 'wall.png' }).or(samples.first())).toBeVisible()
  const states = await samples.evaluateAll((els) => els.map((e) => e.getAttribute('data-background')))
  expect(states.sort()).toEqual(['removed', 'transparent', 'unavailable'])
  await expect(page.locator('[data-background="removed"]').getByRole('img')).toHaveCount(2) // original beside the result
  await expect(page.getByTestId('import-remove-backgrounds')).toBeChecked() // on by default
  await page.getByTestId('import-start').click()
  await expect(page.getByTestId('import-result')).toContainText('3 imported, 0 failed', { timeout: 90_000 })
  expect(await alphaByName(owner)).toEqual({ 'Wall shirt': true, 'Clear tee': true, 'Busy top': false })
  await expect(rowOf(page, 'Wall shirt')).toContainText('background removed')
  await expect(rowOf(page, 'Busy top')).toContainText('background could not be removed')
  await expect(rowOf(page, 'Clear tee')).not.toContainText('background')
})

test('switching the removal off imports every photo as it is', async ({ page }) => {
  test.setTimeout(120_000)
  const { owner } = await openArchive(page, 'imp-keep')
  await page.getByTestId('import-remove-backgrounds').uncheck()
  await page.getByTestId('import-start').click()
  await expect(page.getByTestId('import-result')).toContainText('3 imported, 0 failed', { timeout: 90_000 })
  expect(await alphaByName(owner)).toEqual({ 'Wall shirt': false, 'Clear tee': true, 'Busy top': false })
  await expect(page.getByTestId('import-progress')).not.toContainText('background removed')
})

test('a row whose upload committed but whose answer was lost is retried with the same choice and is not duplicated', async ({
  page,
  browserName,
}) => {
  test.setTimeout(150_000)
  const { owner } = await openArchive(page, 'imp-retry')
  let calls = 0
  const assetsOf = () =>
    withDb(async (db) =>
      Object.fromEntries(
        (
          await db.query('select name, image_id from public.clothing_items where owner = $1', [owner])
        ).rows.map((r) => [r.name as string, r.image_id as string]),
      ),
    )
  let before: Record<string, string> = {}
  await page.route('**/functions/v1/upload-image', async (route) => {
    calls++
    if (calls !== 2) return route.continue()
    // Chromium only (WebKit cannot re-send a multipart body): the server commits the row, the client is told it failed.
    if (browserName === 'chromium') await route.fetch()
    return route.fulfill({ status: 500, body: '{}' })
  })
  await page.getByTestId('import-start').click()
  await expect(page.getByTestId('import-retry')).toBeVisible({ timeout: 90_000 })
  if (browserName === 'chromium') {
    // the lost-answer row is already stored (the committed upload), though the screen shows it as failed
    before = await assetsOf()
    expect(Object.keys(before)).toHaveLength(3)
  }
  await page.getByTestId('import-retry').click()
  await expect(page.getByTestId('import-result')).toContainText('3 imported, 0 failed', { timeout: 90_000 })
  const got = await alphaByName(owner)
  expect(Object.keys(got).sort()).toEqual(['Busy top', 'Clear tee', 'Wall shirt'])
  expect(got['Wall shirt']).toBe(true)
  const items = await withDb(
    async (db) =>
      (await db.query('select count(*)::int n from public.clothing_items where owner = $1', [owner])).rows[0]
        .n as number,
  )
  expect(items).toBe(3) // no second item for the replayed row
  if (browserName === 'chromium') expect(await assetsOf()).toEqual(before) // every row kept the asset its first attempt stored: the replay stored nothing new
})
