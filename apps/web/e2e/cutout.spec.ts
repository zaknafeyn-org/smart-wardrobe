import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { openEditor, pickAll } from './editor-helpers'
import { makePng, newMember, signIn, userId, withDb } from './helpers'

/** A studio photo: a plain white wall and a dark blue garment (opaque PNG, no alpha). */
const studio = (w = 160, h = 200) =>
  makePng(w, h, (x, y) =>
    x > w / 4 && x < (w * 3) / 4 && y > h / 5 && y < (h * 4) / 5 ? [20, 40, 120, 255] : [255, 255, 255, 255],
  )
/** A transparent cut-out already. */
const sprite = () =>
  makePng(160, 200, (x, y) => (x > 40 && x < 120 && y > 40 && y < 160 ? [30, 160, 90, 255] : [0, 0, 0, 0]))
/** A busy photo: every pixel different, no plain background. */
const busy = () => {
  let s = 99
  return makePng(120, 160, () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    return [s & 255, (s >> 8) & 255, (s >> 16) & 255, 255]
  })
}

/** Alpha of the pixel at (fx, fy) fractions of an image element, read from its decoded pixels. */
const alphaAt = (img: Locator, fx: number, fy: number) =>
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

async function member(page: Page, tag: string) {
  const who = await newMember(tag)
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  return { who, owner: await userId(who.email) }
}
const pick = (page: Page, name: string, buffer: Buffer) =>
  page.getByTestId('file-input').setInputFiles({ name, mimeType: 'image/png', buffer })
const upload = async (page: Page) => {
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Tops' })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Item added' })).toBeVisible()
}
const assets = (owner: string) =>
  withDb(
    async (db) =>
      (
        await db.query('select has_alpha from public.image_assets where owner = $1 order by created_at', [
          owner,
        ])
      ).rows as { has_alpha: boolean }[],
  )
const choice = (page: Page) => page.getByTestId('background-choice')

test('a photo on a white wall is offered without its background, shown beside the original, and stored transparent', async ({
  page,
}) => {
  const { owner } = await member(page, 'cut-single')
  await page.goto('/clothes/new')
  await pick(page, 'tee.png', studio())
  await expect(choice(page)).toHaveAttribute('data-background', 'removed')
  const result = page.getByTestId('cutout-result')
  await expect(result).toBeVisible()
  await expect(page.getByRole('img', { name: 'Original photo with its background' })).toBeVisible()
  expect(await alphaAt(result, 0.02, 0.02)).toBe(0) // the wall is gone
  expect(await alphaAt(result, 0.5, 0.5)).toBe(255) // the garment stays
  await expect(page.getByTestId('opaque-warning')).toHaveCount(0) // it is no longer an opaque photo
  await upload(page)
  expect(await assets(owner)).toEqual([{ has_alpha: true }])
  // what the grid shows is the stored thumbnail: transparent corner
  await page.goto('/clothes')
  expect(await alphaAt(page.locator('[data-card-id] img').first(), 0.02, 0.02)).toBe(0)
})

test('undo keeps the background, the original is uploaded, and the removal can be redone', async ({
  page,
}) => {
  const { owner } = await member(page, 'cut-undo')
  await page.goto('/clothes/new')
  await pick(page, 'tee.png', studio())
  await expect(choice(page)).toHaveAttribute('data-background', 'removed')
  await page.getByRole('button', { name: 'Undo: keep the background' }).click()
  await expect(choice(page)).toHaveAttribute('data-background', 'present')
  expect(await alphaAt(page.getByTestId('preview'), 0.02, 0.02)).toBe(255) // the wall is back
  await expect(page.getByTestId('opaque-warning')).toBeVisible() // still the usual nonblocking warning
  await page.getByRole('button', { name: 'Remove the background' }).click()
  await expect(choice(page)).toHaveAttribute('data-background', 'removed')
  await page.getByRole('button', { name: 'Undo: keep the background' }).click()
  await expect(choice(page)).toHaveAttribute('data-background', 'present')
  await upload(page) // uploading with the background is always possible
  expect(await assets(owner)).toEqual([{ has_alpha: false }])
  await page.goto('/clothes')
  expect(await alphaAt(page.locator('[data-card-id] img').first(), 0.02, 0.02)).toBe(255)
})

test('an image that is already transparent gets no offer, and a busy photo says it cannot be cut and still uploads', async ({
  page,
}) => {
  const { owner } = await member(page, 'cut-other')
  await page.goto('/clothes/new')
  await pick(page, 'sprite.png', sprite())
  await expect(page.getByTestId('preview')).toBeVisible()
  await expect(choice(page)).toHaveCount(0)
  await expect(page.getByTestId('opaque-warning')).toHaveCount(0)
  await pick(page, 'busy.png', busy())
  await expect(choice(page)).toHaveAttribute('data-background', 'unavailable')
  await expect(choice(page)).toContainText('could not be removed')
  await expect(page.getByTestId('opaque-warning')).toBeVisible()
  await upload(page)
  expect(await assets(owner)).toEqual([{ has_alpha: false }])
})

test('in a batch each row has its own choice: one cut, one undone, one already transparent', async ({
  page,
}) => {
  const { owner } = await member(page, 'cut-batch')
  await page.goto('/clothes/review')
  await expect(page.getByLabel('Category for all').getByRole('option', { name: 'Tops' })).toBeAttached()
  await page.getByTestId('review-files').setInputFiles([
    { name: 'a-cut.png', mimeType: 'image/png', buffer: studio() },
    { name: 'b-keep.png', mimeType: 'image/png', buffer: studio(140, 180) },
    { name: 'c-clear.png', mimeType: 'image/png', buffer: sprite() },
  ])
  const row = (n: string) => page.locator(`[data-row="${n}"]`)
  for (const n of ['a-cut.png', 'b-keep.png', 'c-clear.png'])
    await expect(row(n)).toHaveAttribute('data-status', 'ready')
  await expect(row('a-cut.png').getByTestId('background-choice')).toHaveAttribute(
    'data-background',
    'removed',
  )
  await expect(row('c-clear.png').getByTestId('background-choice')).toHaveCount(0)
  await row('b-keep.png').getByRole('button', { name: 'Undo: keep the background' }).click()
  await expect(row('b-keep.png').getByTestId('background-choice')).toHaveAttribute(
    'data-background',
    'present',
  )
  await expect(row('a-cut.png').getByTestId('background-choice')).toHaveAttribute(
    'data-background',
    'removed',
  ) // independent
  await page.getByLabel('Category for all').selectOption({ label: 'Tops' })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByTestId('review-summary')).toContainText('3 added', { timeout: 45_000 })
  const got = await withDb(
    async (db) =>
      (
        await db.query(
          `select i.name, a.has_alpha from public.clothing_items i join public.image_assets a on a.id = i.image_id where i.owner = $1`,
          [owner],
        )
      ).rows as { name: string | null; has_alpha: boolean }[],
  )
  expect(got.map((r) => r.has_alpha).sort()).toEqual([false, true, true]) // b kept its wall; a and c are transparent
})

test('replacing an image offers the same removal with undo, and the stored image is transparent', async ({
  page,
}) => {
  const { owner } = await member(page, 'cut-replace')
  await page.goto('/clothes/new')
  await pick(page, 'first.png', sprite())
  await upload(page)
  await page.goto('/clothes')
  await page
    .getByRole('button', { name: /^Open / })
    .first()
    .click()
  await page.getByRole('link', { name: 'Edit' }).click()
  await page
    .getByTestId('replace-file')
    .setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: studio() })
  await expect(choice(page)).toHaveAttribute('data-background', 'removed')
  await page.getByRole('button', { name: 'Undo: keep the background' }).click()
  await expect(choice(page)).toHaveAttribute('data-background', 'present')
  await page.getByRole('button', { name: 'Remove the background' }).click()
  await expect(choice(page)).toHaveAttribute('data-background', 'removed')
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(page.getByText('Image replaced.')).toBeVisible()
  const a = await withDb(
    async (db) =>
      (
        await db.query(
          'select a.has_alpha from public.clothing_items i join public.image_assets a on a.id = i.image_id where i.owner = $1',
          [owner],
        )
      ).rows,
  )
  expect(a).toEqual([{ has_alpha: true }])
})

/** The same canvas as `studio`, with a small red block in the middle instead of a large blue garment. */
const smallShirt = (w = 160, h = 200) =>
  makePng(w, h, (x, y) =>
    x > w * 0.4 && x < w * 0.6 && y > h * 0.4 && y < h * 0.6 ? [200, 30, 30, 255] : [255, 255, 255, 255],
  )

test('a garment saved without its background does not hide the garment below it in an outfit', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  })
  await member(page, 'cut-outfit')
  await page.goto('/clothes/review')
  await expect(page.getByLabel('Category for all').getByRole('option', { name: 'Tops' })).toBeAttached()
  await page.getByTestId('review-files').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: studio() },
    { name: 'small.png', mimeType: 'image/png', buffer: smallShirt() },
  ])
  await page.getByLabel('Name (optional) wide.png').fill('Wide coat')
  await page.getByLabel('Name (optional) small.png').fill('Small shirt')
  await expect(page.locator('[data-row="small.png"]').getByTestId('background-choice')).toHaveAttribute(
    'data-background',
    'removed',
  )
  await page.getByLabel('Category for all').selectOption({ label: 'Tops' })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByTestId('review-summary')).toContainText('2 added', { timeout: 45_000 })

  await openEditor(page)
  await pickAll(page, ['Wide coat', 'Small shirt'])
  await page.getByRole('button', { name: 'Prepare PNG' }).click()
  await expect(page.getByTestId('export').getByRole('status')).toContainText('is ready', { timeout: 30_000 })
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download', exact: true }).click(),
  ])
  const bytes = readFileSync((await d.path())!)
  const blue = await page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(
      new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }),
    )
    const c = document.createElement('canvas')
    c.width = bmp.width
    c.height = bmp.height
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.drawImage(bmp, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < d.length; i += 4) if (d[i]! < 60 && d[i + 1]! < 80 && d[i + 2]! > 90) n++
    return n / (c.width * c.height)
  }, bytes.toString('base64'))
  expect(blue).toBeGreaterThan(0.03) // the coat is visible around the small shirt instead of being covered by its white wall
})
