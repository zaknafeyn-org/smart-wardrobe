import { expect, test } from '@playwright/test'
import { NAMES, openEditor, pickAll, withGarments } from './editor-helpers'
import { makePng, withDb } from './helpers'

const sprite = (w: number, h: number, rgb: [number, number, number]) =>
  makePng(w, h, (x, y) =>
    x > w / 4 && x < (w * 3) / 4 && y > h / 4 && y < (h * 3) / 4 ? [...rgb, 255] : [0, 0, 0, 0],
  )

test('replacing a garment image of another shape refreshes the published preview without republishing', async ({
  page,
}) => {
  test.setTimeout(180_000)
  const { owner } = await withGarments(page, 'refresh')
  await openEditor(page)
  await pickAll(page, [NAMES[0]!, NAMES[1]!])
  await page.getByRole('textbox', { name: 'Name' }).fill('Refreshing look')
  await page.getByRole('button', { name: 'Publish outfit' }).click()
  await expect(page.getByTestId('publish-status')).toHaveAttribute('data-step', 'done', { timeout: 60_000 })
  const read = () =>
    withDb(
      async (db) =>
        (
          await db.query(
            `select v.preview_asset, v.published_at::text as published_at, o.revision,
                (select count(*)::int from public.outfit_items i where i.version = v.id) as layers,
                (select outfit_count from public.usage where user_id = o.owner) as outfit_count
             from public.outfits o join public.outfit_versions v on v.outfit = o.id and v.kind = 'published' where o.owner = $1`,
            [owner],
          )
        ).rows[0] as {
          preview_asset: string
          published_at: string
          revision: number
          layers: number
          outfit_count: number
        },
    )
  const before = await read()

  // a real replacement through the app: a different shape (tall instead of wide)
  await page.goto('/clothes')
  await page.getByRole('button', { name: `Open ${NAMES[0]}` }).click()
  await page.getByRole('link', { name: 'Edit' }).click()
  await expect(page.getByRole('heading', { name: 'Edit item' })).toBeVisible()
  await page
    .getByTestId('replace-file')
    .setInputFiles({ name: 'tall.png', mimeType: 'image/png', buffer: sprite(120, 240, [200, 60, 60]) })
  await expect(page.getByRole('img', { name: 'Preview of the new image' })).toBeVisible()
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(page.getByText('Image replaced.')).toBeVisible()

  // opening the grid redraws the stale preview on its own
  await page.goto('/outfits')
  const card = page.getByTestId('outfit-grid').getByRole('link', { name: /Refreshing look/ })
  await expect(card).toBeVisible()
  await expect(card).not.toContainText('Preview outdated', { timeout: 60_000 })
  await expect(page.getByTestId('refresh-status')).toHaveCount(0)
  const img = card.locator('img')
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0)

  const after = await read()
  expect(after.preview_asset).not.toBe(before.preview_asset)
  expect(after).toMatchObject({
    published_at: before.published_at,
    revision: before.revision,
    layers: 2,
    outfit_count: 1,
  })
  const old = await withDb(
    async (db) =>
      (await db.query('select state from public.image_assets where id = $1', [before.preview_asset]))
        .rows[0] as { state: string } | undefined,
  )
  expect(old?.state).toBe('pending_delete')

  // a second visit has nothing left to do
  await page.reload()
  await expect(card).toBeVisible()
  await expect(page.getByTestId('refresh-status')).toHaveCount(0)
  expect((await read()).preview_asset).toBe(after.preview_asset)
})
