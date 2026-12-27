import { expect, test } from '@playwright/test'
import { NAMES, openEditor, pickAll, withGarments } from './editor-helpers'
import { withDb } from './helpers'

const done = (p: import('@playwright/test').Page) =>
  expect(p.getByTestId('publish-status')).toHaveAttribute('data-step', 'done', { timeout: 60_000 })

async function publish(page: import('@playwright/test').Page, name: string, garments: string[]) {
  await openEditor(page)
  await pickAll(page, garments)
  await page.getByRole('textbox', { name: 'Name' }).fill(name)
  await page.getByRole('button', { name: 'Publish outfit' }).click()
  await done(page)
}

test('find outfits by garment, copy one, and see use on the clothes screen', async ({ page }) => {
  test.setTimeout(240_000)
  const { owner } = await withGarments(page, 'discover')
  await publish(page, 'Look A', [NAMES[0]!, NAMES[1]!])
  await publish(page, 'Look B', [NAMES[0]!])
  // a draft only: it uses the coat, but a draft does not make a garment "used"
  await openEditor(page)
  await pickAll(page, [NAMES[2]!])
  await page.getByRole('textbox', { name: 'Name' }).fill('Look C')
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'clean', { timeout: 15_000 })
  const ids = await withDb(
    async (db) =>
      Object.fromEntries(
        (await db.query('select id, name from public.clothing_items where owner = $1', [owner])).rows.map(
          (r: { id: string; name: string }) => [r.name, r.id],
        ),
      ) as Record<string, string>,
  )

  // ---- clothes screen: usage filter and sort count published outfits only
  await page.goto('/clothes')
  await page.getByLabel('Sort').selectOption('used_desc')
  const names = () => page.getByTestId('grid').getByRole('button', { name: /^Open / })
  await expect(names().first()).toHaveAccessibleName(`Open ${NAMES[0]}`)
  await page.getByRole('button', { name: 'Filters' }).click()
  await page.getByLabel('Use in outfits').selectOption('unused')
  await page.getByRole('button', { name: 'Show results' }).click()
  await expect(names()).toHaveCount(1)
  await expect(names().first()).toHaveAccessibleName(`Open ${NAMES[2]}`)
  // the coat is only in a draft: not "used", but the draft is listed apart as private
  await names().first().click()
  await expect(page.getByText('Not in any published outfit yet.')).toBeVisible()
  await expect(page.getByTestId('linked-drafts').getByRole('link', { name: 'Look C' })).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).first().click()
  // the unused list is cached; publishing through the app (no reload) must refresh it when the member returns
  await page.getByRole('link', { name: 'Outfits' }).click()
  await page.getByRole('link', { name: 'New outfit' }).click()
  await pickAll(page, [NAMES[2]!])
  await page.getByRole('textbox', { name: 'Name' }).fill('Look D')
  await page.getByRole('button', { name: 'Publish outfit' }).click()
  await done(page)
  await page.getByRole('link', { name: 'Clothes' }).click()
  await expect(names()).toHaveCount(0)
  await page.getByRole('button', { name: 'Filters (1)' }).click()
  await page.getByLabel('Use in outfits').selectOption('used')
  await page.getByRole('button', { name: 'Show results' }).click()
  await expect(names()).toHaveCount(3)

  // ---- garment detail links to published outfits only, and to the filtered grid
  await names().first().click()
  const linked = page.getByTestId('linked-outfits')
  await expect(linked.getByRole('link', { name: 'Look A' })).toBeVisible()
  await expect(linked.getByRole('link', { name: 'Look B' })).toBeVisible()
  await expect(linked.getByRole('link', { name: 'Look C' })).toHaveCount(0)
  await expect(page.getByTestId('linked-count')).toHaveText('In 2 published outfits')
  await expect(page.getByTestId('linked-drafts')).toHaveCount(0) // the red tee is in no draft-only outfit
  await linked.getByRole('link', { name: 'View all outfits with this garment' }).click()
  await expect(page).toHaveURL(new RegExp(`/outfits\\?.*garments`))
  const grid = page.getByTestId('outfit-grid')
  await expect(grid.getByRole('link', { name: /Look A/ })).toBeVisible()
  await expect(grid.getByRole('link', { name: /Look B/ })).toBeVisible()
  await expect(page.getByTestId('garment-filter')).toContainText(NAMES[0]!)

  // ---- narrowing: both garments, then the filter chip removed
  await page.goto(`/outfits?garments=${ids[NAMES[0]!]}&garments=${ids[NAMES[1]!]}`)
  await expect(grid.getByRole('link', { name: /Look A/ })).toBeVisible()
  await expect(grid.getByRole('link', { name: /Look B/ })).toBeVisible() // any selected garment matches by default
  await page.getByLabel('Must contain all of them').check()
  await expect(grid.getByRole('link', { name: /Look A/ })).toBeVisible()
  await expect(grid.getByRole('link', { name: /Look B/ })).toHaveCount(0)
  await page.goto(`/outfits?garments=${ids[NAMES[1]!]}&garments=${ids[NAMES[2]!]}`)
  await page.getByLabel('Must contain all of them').check()
  await expect(page.getByText('No outfit has all of these')).toBeVisible() // jeans and coat never share a publication
  await page.getByLabel('Must contain all of them').uncheck()
  await page.getByRole('button', { name: 'Drafts' }).click()
  await expect(grid.getByRole('link', { name: /Look C/ })).toBeVisible() // drafts can be found by garment too
  await page.getByRole('button', { name: 'Remove Blue jeans from the filter' }).click()
  await page.getByRole('button', { name: 'Remove Green coat from the filter' }).click()
  await expect(page).not.toHaveURL(/garments/)
  await page.goto('/outfits?garments=not-an-id')
  await expect(page.getByTestId('outfit-grid')).toBeVisible() // a malformed link is ignored, not an error

  // ---- duplicate: a private draft; an archived garment is left out and reported
  await page.goto('/outfits')
  await page.getByRole('button', { name: 'Duplicate Look A' }).click()
  await expect(page.getByTestId('outfit-notice')).toContainText('A copy was created as a draft.')
  await withDb(async (db) => {
    await db.query('update public.clothing_items set archived_at = now() where id = $1', [ids[NAMES[1]!]])
  })
  await page.getByRole('button', { name: 'Duplicate Look A' }).click()
  await expect(page.getByTestId('outfit-notice')).toContainText('1 archived garment was left out')
  await page.getByRole('button', { name: 'Drafts' }).click()
  await expect(grid.getByRole('link', { name: /Look A/ })).toHaveCount(2)
  const rows = await withDb(
    async (db) =>
      (
        await db.query(
          `select (select count(*)::int from public.outfits where owner = $1) as outfits,
                  (select outfit_count from public.usage where user_id = $1) as counted`,
          [owner],
        )
      ).rows[0] as { outfits: number; counted: number },
  )
  expect(rows).toEqual({ outfits: 6, counted: 3 })
  // everything archived: nothing to copy, and the message says why
  await withDb(async (db) => {
    await db.query('update public.clothing_items set archived_at = now() where owner = $1', [owner])
  })
  await page.getByRole('button', { name: 'Published' }).click()
  await page.getByRole('button', { name: 'Duplicate Look B' }).click()
  await expect(page.getByTestId('outfit-notice')).toContainText('nothing to copy')
})
