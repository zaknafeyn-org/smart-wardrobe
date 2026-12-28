import { expect, test, type Locator, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { makePng, newMember, signIn, userId, withDb } from './helpers'

const W = 160
const H = 200
const inGarment = (x: number, y: number) => x > 40 && x < 120 && y > 40 && y < 160
const inHalo = (x: number, y: number) => x > 32 && x < 128 && y > 32 && y < 168
/** A white wall, a dark garment, and a soft grey halo (the shadow) around the garment. */
const halo = (blue = 120) =>
  makePng(W, H, (x, y) =>
    inGarment(x, y) ? [20, 40, blue, 255] : inHalo(x, y) ? [212, 212, 212, 255] : [255, 255, 255, 255],
  )
/** A white wall and a dark garment with a closed white window in the middle. */
const windowed = () =>
  makePng(W, H, (x, y) =>
    x > 70 && x < 90 && y > 90 && y < 110
      ? [255, 255, 255, 255]
      : inGarment(x, y)
        ? [20, 40, 120, 255]
        : [255, 255, 255, 255],
  )
// positions as fractions of the picture
const HALO_AT: [number, number] = [36 / W, 100 / H] // inside the halo, left of the garment
const WINDOW_AT: [number, number] = [80 / W, 100 / H]
const GARMENT_AT: [number, number] = [55 / W, 100 / H]

const alphaAt = (img: Locator, [fx, fy]: [number, number]) =>
  img.evaluate(
    async (el, [x, y]) => {
      const i = el as HTMLImageElement
      await i.decode()
      const c = document.createElement('canvas')
      c.width = i.naturalWidth
      c.height = i.naturalHeight
      const ctx = c.getContext('2d')!
      ctx.drawImage(i, 0, 0)
      return ctx.getImageData(Math.floor(c.width * x!), Math.floor(c.height * y!), 1, 1).data[3]!
    },
    [fx, fy],
  )
/** Waits until the pixel reaches the wanted alpha: the preview follows the slider asynchronously. */
const expectAlpha = (img: Locator, at: [number, number], want: number) =>
  expect.poll(() => alphaAt(img, at), { timeout: 20_000 }).toBe(want)

async function member(page: Page, tag: string) {
  const who = await newMember(tag)
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  return { who, owner: await userId(who.email) }
}
const pick = (page: Page, name: string, buffer: Buffer) =>
  page.getByTestId('file-input').setInputFiles({ name, mimeType: 'image/png', buffer })
const result = (page: Page) => page.getByTestId('cutout-result')
const slider = (page: Page) => page.getByTestId('cutout-slider')

test('the slider takes the halo along while it moves, the checkbox opens enclosed areas, and the stored image matches', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const { owner } = await member(page, 'tune-single')
  await page.goto('/clothes/new')
  await pick(page, 'halo.png', halo())
  await expect(result(page)).toBeVisible()
  await expectAlpha(result(page), [0.02, 0.02], 0) // the wall goes
  await expectAlpha(result(page), HALO_AT, 255) // the automatic value keeps the halo: the "wrapped" look
  const start = Number(await slider(page).inputValue())
  expect(start).toBeGreaterThanOrEqual(6)

  await slider(page).fill('60') // right: nearby colours and shadows
  await expectAlpha(result(page), HALO_AT, 0) // live: the halo disappears from the preview
  await expectAlpha(result(page), GARMENT_AT, 255)
  // the committed picture and the stored image follow the final value
  await expect(page.getByTestId('preview')).toBeVisible()
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Tops' })
  await expect(slider(page)).toHaveValue('60')
  await page.waitForTimeout(1500) // let the pause commit the value before uploading
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Item added' })).toBeVisible()
  await page.goto('/clothes')
  await expectAlpha(page.locator('[data-card-id] img').first(), HALO_AT, 0)
  expect(
    await withDb(
      async (db) =>
        (await db.query('select count(*)::int n from public.image_assets where owner = $1', [owner])).rows[0]
          .n as number,
    ),
  ).toBe(1)
})

test('exact colour on the left and the automatic value come back with one press', async ({ page }) => {
  test.setTimeout(120_000)
  await member(page, 'tune-reset')
  await page.goto('/clothes/new')
  await pick(page, 'halo.png', halo())
  await expect(result(page)).toBeVisible()
  const auto = await slider(page).inputValue()
  await expect(page.getByRole('button', { name: 'Back to automatic' })).toBeDisabled()
  await slider(page).fill('60')
  await expectAlpha(result(page), HALO_AT, 0)
  await slider(page).fill('0') // exact colour only: the white wall still goes, the halo stays
  await expectAlpha(result(page), HALO_AT, 255)
  await expectAlpha(result(page), [0.02, 0.02], 0)
  await slider(page).fill('60')
  await expectAlpha(result(page), HALO_AT, 0)
  await page.getByRole('button', { name: 'Back to automatic' }).click()
  await expect(slider(page)).toHaveValue(auto)
  await expectAlpha(result(page), HALO_AT, 255)
  await expect(page.getByRole('button', { name: 'Back to automatic' })).toBeDisabled()
})

test('enclosed background areas stay by default and go when the option is on, in the preview and in the stored image', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await member(page, 'tune-enclosed')
  await page.goto('/clothes/new')
  await pick(page, 'window.png', windowed())
  await expect(result(page)).toBeVisible()
  await expect(page.getByTestId('cutout-enclosed')).not.toBeChecked()
  await expectAlpha(result(page), WINDOW_AT, 255) // the window is kept by default
  await page.getByTestId('cutout-enclosed').check()
  await expectAlpha(result(page), WINDOW_AT, 0)
  await expectAlpha(result(page), GARMENT_AT, 255)
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Tops' })
  await expect(page.getByTestId('preview')).toBeVisible()
  await page.waitForTimeout(1000)
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Item added' })).toBeVisible()
  await page.goto('/clothes')
  await expectAlpha(page.locator('[data-card-id] img').first(), WINDOW_AT, 0)
})

test('in a batch each row keeps its own value and only an open row holds a preview', async ({ page }) => {
  test.setTimeout(150_000)
  const { owner } = await member(page, 'tune-batch')
  await page.goto('/clothes/review')
  await expect(page.getByLabel('Category for all').getByRole('option', { name: 'Tops' })).toBeAttached()
  await page.getByTestId('review-files').setInputFiles([
    { name: 'a-halo.png', mimeType: 'image/png', buffer: halo() },
    { name: 'b-halo.png', mimeType: 'image/png', buffer: halo() },
  ])
  const row = (n: string) => page.locator(`[data-row="${n}"]`)
  for (const n of ['a-halo.png', 'b-halo.png'])
    await expect(row(n).getByTestId('cutout-adjust')).toBeVisible()
  await expect(row('a-halo.png').getByTestId('cutout-slider')).toHaveCount(0) // closed: no slider, no session
  await row('a-halo.png').getByTestId('cutout-adjust').click()
  await expect(row('a-halo.png').getByTestId('cutout-slider')).toBeVisible()
  await expect(row('b-halo.png').getByTestId('cutout-slider')).toHaveCount(0)
  await row('a-halo.png').getByTestId('cutout-slider').fill('60')
  await expectAlpha(row('a-halo.png').getByTestId('cutout-result'), HALO_AT, 0)
  await expect(row('a-halo.png')).toHaveAttribute('data-status', 'ready', { timeout: 20_000 })
  await page.waitForTimeout(1500)
  await expect(row('a-halo.png')).toHaveAttribute('data-status', 'ready')
  await expect(row('a-halo.png').getByTestId('cutout-slider')).toHaveValue('60')
  await page.getByLabel('Category for all').selectOption({ label: 'Tops' })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByTestId('review-summary')).toContainText('2 added', { timeout: 45_000 })
  await page.goto('/clothes')
  const names = await withDb(async (db) =>
    (
      await db.query(`select i.id from public.clothing_items i where i.owner = $1 order by i.created_at`, [
        owner,
      ])
    ).rows.map((r) => r.id as string),
  )
  expect(names).toHaveLength(2)
  const alphas: number[] = []
  for (const id of names) alphas.push(await alphaAt(page.locator(`[data-card-id="${id}"] img`), HALO_AT))
  expect(alphas.sort()).toEqual([0, 255]) // a was widened, b kept the automatic value
})

test('the import review moves one value for every row, shows it live on the samples, and stores it', async ({
  page,
}) => {
  test.setTimeout(150_000)
  const { owner } = await member(page, 'tune-import')
  await page.goto('/profile/import')
  const csv = 'image,name,category\nimages/a.png,Halo one,Tops\nimages/b.png,Halo two,Tops\n'
  await page.getByTestId('import-file').setInputFiles({
    name: 'wardrobe.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      zipSync({ 'manifest.csv': strToU8(csv), 'images/a.png': halo(), 'images/b.png': halo(160) }),
    ),
  })
  const samples = page.getByTestId('import-samples')
  await expect(samples).toBeVisible({ timeout: 30_000 })
  const first = samples.locator('li').first().getByRole('img', { name: 'Photo without its background' })
  await expectAlpha(first, HALO_AT, 255)
  await page.getByTestId('cutout-slider').fill('60')
  await expectAlpha(first, HALO_AT, 0) // the sample follows the slider
  await page.getByTestId('import-start').click()
  await expect(page.getByTestId('import-result')).toContainText('2 imported, 0 failed', { timeout: 90_000 })
  await page.goto('/clothes')
  const ids = await withDb(async (db) =>
    (await db.query('select id from public.clothing_items where owner = $1', [owner])).rows.map(
      (r) => r.id as string,
    ),
  )
  expect(ids).toHaveLength(2)
  for (const id of ids) await expectAlpha(page.locator(`[data-card-id="${id}"] img`), HALO_AT, 0)
})
