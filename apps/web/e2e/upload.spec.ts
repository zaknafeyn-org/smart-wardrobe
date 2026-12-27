import { expect, test, type Page } from '@playwright/test'
import { makeJpeg, makePng, newMember, signIn, userId, withDb } from './helpers'

const FN = '/functions/v1/upload-image'

/** Opaque margin-free sprite: 200x100 transparent canvas with a 100x40 block (left half green, right half orange). */
const sprite = () =>
  makePng(200, 100, (x, y) =>
    x >= 50 && x < 150 && y >= 30 && y < 70
      ? x < 100
        ? [30, 160, 90, 255]
        : [230, 140, 30, 255]
      : [0, 0, 0, 0],
  )

async function start(page: Page, tag: string, quota?: { items?: number }) {
  const who = await newMember(tag)
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  const id = await userId(who.email)
  if (quota?.items !== undefined)
    await withDb((db) =>
      db.query('update public.user_quotas set max_items = $2 where user_id = $1', [id, quota.items]),
    )
  await page.goto('/clothes/new')
  return { who, id }
}
const pick = (page: Page, name: string, mimeType: string, buffer: Buffer) =>
  page.getByTestId('file-input').setInputFiles({ name, mimeType, buffer })
const finish = async (page: Page, category = 'Tops') => {
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: category })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
}
const assetsOf = (id: string) =>
  withDb(
    async (db) =>
      (
        await db.query(
          'select width, height, has_alpha, main_bytes, thumb_bytes from public.image_assets where owner = $1',
          [id],
        )
      ).rows,
  )
const objectsOf = (id: string) =>
  withDb(
    async (db) =>
      (
        await db.query(
          "select count(*)::int n from storage.objects where bucket_id = 'wardrobe' and name like $1",
          [`${id}/%`],
        )
      ).rows[0].n as number,
  )
const reservations = (id: string) =>
  withDb(
    async (db) =>
      (await db.query('select count(*)::int n from public.reservations where owner = $1', [id])).rows[0]
        .n as number,
  )

test('only optimized WebP leaves the browser, transparency survives, and the source is never sent', async ({
  page,
}) => {
  // Record exactly what the app hands to fetch (multipart bodies with Blobs are not visible to request events in Chromium).
  await page.addInitScript(() => {
    const w = window as unknown as { __sent: unknown[] }
    w.__sent = []
    const orig = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const body = init?.body
      const entry: Record<string, unknown> = { url, method: init?.method ?? 'GET', parts: [] }
      if (body instanceof FormData) {
        for (const [key, v] of body.entries()) {
          if (v instanceof Blob) {
            const head = new Uint8Array(await v.slice(0, 12).arrayBuffer())
            ;(entry.parts as unknown[]).push({
              key,
              type: v.type,
              size: v.size,
              riff: String.fromCharCode(...head.slice(0, 4)),
              webp: String.fromCharCode(...head.slice(8, 12)),
            })
          } else (entry.parts as unknown[]).push({ key, text: String(v).length })
        }
      } else if (body) entry.chars = typeof body === 'string' ? body.length : -1
      w.__sent.push(entry)
      return orig(input, init)
    }
  })
  const { id } = await start(page, 'upl-net')
  const png = sprite()
  await pick(page, 'sprite.png', 'image/png', png)
  await expect(page.getByTestId('preview')).toBeVisible()
  await expect(page.getByTestId('opaque-warning')).toHaveCount(0) // it has transparency
  await finish(page)
  await expect(page.getByTestId('stored-thumb')).toBeVisible()

  const sent = (await page.evaluate(() => (window as unknown as { __sent: unknown[] }).__sent)) as {
    url: string
    method: string
    parts: { key: string; type?: string; size?: number; riff?: string; webp?: string }[]
    chars?: number
  }[]
  const uploads = sent.filter((r) => r.url.includes(FN))
  expect(uploads).toHaveLength(1)
  const files = uploads[0]!.parts.filter((p) => p.type !== undefined)
  expect(files.map((f) => f.key).sort()).toEqual(['main', 'thumb']) // exactly two files, nothing else
  for (const f of files) expect(f).toMatchObject({ type: 'image/webp', riff: 'RIFF', webp: 'WEBP' }) // real WebP, not a PNG fallback
  expect(files.find((f) => f.key === 'main')!.size!).toBeLessThanOrEqual(512_000)
  expect(files.find((f) => f.key === 'thumb')!.size!).toBeLessThanOrEqual(102_400)
  // No request anywhere carried a file other than those two (the PNG source never left the page).
  const withFiles = sent.filter((r) => r.parts.some((p) => p.type !== undefined))
  expect(withFiles).toHaveLength(1)
  // Remaining bodies are small JSON calls (taxonomy, usage); none is large enough to carry an image.
  expect(Math.max(0, ...sent.map((r) => r.chars ?? 0))).toBeLessThan(2_000)

  const [a] = await assetsOf(id)
  expect(a).toMatchObject({ has_alpha: true, width: 200, height: 100 })
  expect(await objectsOf(id)).toBe(2)
})

test('trim and quarter turns change the stored geometry', async ({ page }) => {
  const { id } = await start(page, 'upl-ops')
  await pick(page, 'sprite.png', 'image/png', sprite())
  await expect(page.getByTestId('preview')).toBeVisible()
  await page.getByRole('button', { name: 'Trim transparent edges' }).click()
  await expect(page.getByRole('button', { name: 'Trim transparent edges' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect
    .poll(() => page.getByTestId('preview').evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBe(100)
  await page.getByRole('button', { name: 'Rotate right' }).click()
  await expect
    .poll(() =>
      page.getByTestId('preview').evaluate((i: HTMLImageElement) => `${i.naturalWidth}x${i.naturalHeight}`),
    )
    .toBe('40x100')
  await finish(page)
  await expect(page.getByTestId('stored-thumb')).toBeVisible()
  expect((await assetsOf(id))[0]).toMatchObject({ width: 40, height: 100, has_alpha: false }) // trimmed block is fully opaque
  await expect(page.getByTestId('opaque-warning')).toHaveCount(0) // the warning concerns the chosen file, which had transparency
})

test('an opaque JPEG shows a nonblocking warning and still uploads; EXIF orientation is applied', async ({
  page,
}) => {
  const { id } = await start(page, 'upl-jpg')
  const jpeg = await makeJpeg(page, 120, 60, 6) // stored landscape, flagged "rotate 90 CW" => upright is 60x120
  await pick(page, 'photo.jpg', 'image/jpeg', jpeg)
  await expect(page.getByTestId('opaque-warning')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Trim transparent edges' })).toBeDisabled()
  await expect
    .poll(() =>
      page.getByTestId('preview').evaluate((i: HTMLImageElement) => `${i.naturalWidth}x${i.naturalHeight}`),
    )
    .toBe('60x120')
  await finish(page)
  await expect(page.getByTestId('stored-thumb')).toBeVisible()
  expect((await assetsOf(id))[0]).toMatchObject({ width: 60, height: 120, has_alpha: false })
})

test('an oversize or undecodable file is a recoverable error that consumes no capacity and sends nothing', async ({
  page,
}) => {
  const { id } = await start(page, 'upl-bad')
  const calls: string[] = []
  page.on('request', (r) => r.method() === 'POST' && r.url().includes('/functions/') && calls.push(r.url()))
  await pick(
    page,
    'huge.png',
    'image/png',
    Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(21 * 1024 * 1024)]),
  )
  await expect(page.getByRole('alert')).toContainText('larger than 20 MiB')
  await pick(page, 'notes.png', 'image/png', Buffer.from('this is not an image'))
  await expect(page.getByRole('alert')).toContainText('could not be read')
  await expect(page.getByTestId('preview')).toHaveCount(0)
  expect(calls).toEqual([])
  expect(await reservations(id)).toBe(0)
  expect(
    await withDb(
      async (db) =>
        (
          await db.query(
            'select reserved_items, reserved_bytes::int, item_count from public.usage where user_id = $1',
            [id],
          )
        ).rows[0],
    ),
  ).toEqual({ reserved_items: 0, reserved_bytes: 0, item_count: 0 })
  // recoverable: a good file works right after
  await pick(page, 'sprite.png', 'image/png', sprite())
  await expect(page.getByTestId('preview')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a lost connection keeps the prepared image and a retry stores exactly one item', async ({ page }) => {
  const { id } = await start(page, 'upl-retry')
  let dropped = false
  await page.route(`**${FN}`, (route) => {
    if (!dropped) {
      dropped = true
      return route.abort('failed')
    }
    return route.continue()
  })
  await pick(page, 'sprite.png', 'image/png', sprite())
  await expect(page.getByTestId('preview')).toBeVisible()
  await finish(page)
  await expect(page.getByRole('alert')).toContainText('No connection')
  await expect(page.getByTestId('preview')).toBeVisible() // nothing was lost
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByTestId('stored-thumb')).toBeVisible()
  expect(await assetsOf(id)).toHaveLength(1)
  expect(await reservations(id)).toBe(1)
  expect(await objectsOf(id)).toBe(2)
})

test('capacity: the second upload is refused with the reason and leaves no object', async ({ page }) => {
  const { id } = await start(page, 'upl-cap', { items: 1 })
  await pick(page, 'a.png', 'image/png', sprite())
  await finish(page)
  await expect(page.getByTestId('stored-thumb')).toBeVisible()
  await page.getByRole('button', { name: 'Add another' }).click()
  await pick(page, 'a.png', 'image/png', sprite())
  await expect(page.getByTestId('duplicate-hint')).toBeVisible() // same source file seen before
  await finish(page)
  await expect(page.getByRole('alert')).toContainText('item limit')
  expect(await objectsOf(id)).toBe(2)
  expect(await assetsOf(id)).toHaveLength(1)
})

test('a new upload is reflected in the category counts and the remove dialog without a reload', async ({
  page,
}) => {
  await start(page, 'upl-counts')
  await pick(page, 'a.png', 'image/png', sprite())
  await expect(page.getByTestId('preview')).toBeVisible()
  await finish(page)
  await expect(page.getByTestId('stored-thumb')).toBeVisible()
  // Stay inside the SPA so the query cache survives: a stale count would show here.
  await page.getByRole('link', { name: 'Back to Clothes' }).first().click()
  await page.getByTestId('tabbar').getByRole('link', { name: 'Profile' }).click()
  await page.getByRole('link', { name: 'Categories', exact: true }).click()
  await expect(page.locator('li[data-category="tops"] > div').first()).toContainText('(1)')
  await page.getByRole('button', { name: 'Remove Tops' }).click()
  await expect(page.getByRole('dialog')).toContainText('1 item is filed here') // it asks for a destination instead of removing blindly
  await expect(page.getByRole('button', { name: 'Move items and remove' })).toBeDisabled()
})

test('a category is required before uploading', async ({ page }) => {
  const { id } = await start(page, 'upl-cat')
  await pick(page, 'a.png', 'image/png', sprite())
  await expect(page.getByTestId('preview')).toBeVisible()
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Choose a category first')
  expect(await reservations(id)).toBe(0)
})

test('at 320 px the French upload screen has no horizontal overflow and 44 px targets', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const { who } = await start(page, 'upl-320')
  void who
  await page.goto('/profile')
  await page.getByLabel('Language').selectOption('fr')
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await page.goto('/clothes/new')
  await pick(page, 'a.png', 'image/png', sprite())
  await expect(page.getByTestId('preview')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  const small = await page.$$eval(
    'section button, section a, section select, section input:not([type=file])',
    (els) =>
      els
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return r.width > 0 && (r.height < 43.5 || r.width < 43.5)
        })
        .map((e) => e.getAttribute('aria-label') ?? e.textContent),
  )
  expect(small).toEqual([])
})
