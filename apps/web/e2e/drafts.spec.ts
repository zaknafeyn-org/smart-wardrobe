import { expect, test, type Page } from '@playwright/test'
import { NAMES, layer, openEditor, pickAll, withGarments } from './editor-helpers'
import { withDb } from './helpers'

const status = (page: Page) => page.getByTestId('save-status')
const saved = (page: Page) =>
  expect(status(page)).toHaveAttribute('data-status', 'clean', { timeout: 15_000 })
const rows = (owner: string) =>
  withDb(
    async (db) =>
      (
        await db.query(
          `select o.id, o.revision, v.title, (select count(*)::int from public.outfit_items i where i.version = v.id) as layers
         from public.outfits o join public.outfit_versions v on v.outfit = o.id and v.kind = 'draft'
         where o.owner = $1 order by o.created_at`,
          [owner],
        )
      ).rows as { id: string; revision: number; title: string | null; layers: number }[],
  )

test('a composition autosaves, appears under Drafts and reopens exactly', async ({ page }) => {
  const { owner } = await withGarments(page, 'dr-auto')
  await openEditor(page)
  await expect(status(page)).toHaveAttribute('data-status', 'clean')
  await expect(status(page)).toHaveText('Not saved yet.')
  await pickAll(page, [NAMES[0]!, NAMES[1]!])
  await page.getByRole('textbox', { name: 'Name' }).fill('Weekend look')
  await saved(page)
  await expect(status(page)).toHaveText('Saved.')
  const [row] = await rows(owner)
  expect(row).toMatchObject({ title: 'Weekend look', layers: 2 })

  await page.goto('/outfits')
  await page.getByRole('button', { name: 'Drafts' }).click()
  const card = page.getByTestId('outfit-grid').getByRole('link', { name: /Weekend look/ })
  await expect(card).toContainText('2 layers')
  await card.click()
  await expect(page).toHaveURL(new RegExp(`/outfits/${row!.id}/edit`))
  await expect(page.getByTestId('layer-count')).toHaveText('2 of 30 layers')
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Weekend look')
  await expect(layer(page, NAMES[0]!)).toBeVisible()
  // reopening alone must not create a new revision
  await page.waitForTimeout(1500)
  expect((await rows(owner))[0]!.revision).toBe(row!.revision)
})

test('an unfinished empty composition is never stored', async ({ page }) => {
  const { owner } = await withGarments(page, 'dr-empty')
  await openEditor(page)
  await page.getByRole('textbox', { name: 'Name' }).fill('Nothing yet')
  await page.waitForTimeout(1500)
  expect(await rows(owner)).toHaveLength(0)
  await expect(status(page)).toHaveAttribute('data-status', 'empty')
})

test('a second tab saving an obsolete revision is told and can reload or keep a copy', async ({
  page,
  context,
}) => {
  const { owner } = await withGarments(page, 'dr-stale')
  await openEditor(page)
  await pickAll(page, [NAMES[0]!])
  await saved(page)
  const [row] = await rows(owner)
  const url = `/outfits/${row!.id}/edit`

  const other = await context.newPage()
  await other.goto(url)
  await expect(other.getByTestId('layer-count')).toHaveText('1 of 30 layers')
  await pickAll(page, [NAMES[1]!])
  await saved(page)

  await pickAll(other, [NAMES[2]!]) // the other tab still holds the old revision
  await expect(other.getByRole('alert')).toContainText('changed somewhere else')
  expect((await rows(owner))[0]!.layers).toBe(2) // nothing was overwritten
  await other.waitForTimeout(2500)
  expect((await rows(owner))[0]!.layers).toBe(2) // and nothing is retried in the background

  await other.getByRole('button', { name: 'Reload the saved version' }).click()
  await expect(other.getByTestId('layer-count')).toHaveText('2 of 30 layers')
  await expect(other.getByRole('alert')).toHaveCount(0)
  await saved(other)
  await pickAll(other, [NAMES[2]!])
  await saved(other)
  expect((await rows(owner))[0]!.layers).toBe(3)

  // Second round: conflict again, this time keep my work as a separate outfit
  await layer(page, NAMES[1]!).click()
  await page.keyboard.press('Delete')
  await expect(page.getByRole('alert')).toContainText('changed somewhere else')
  await page.getByRole('button', { name: 'Save mine as a copy' }).click()
  await expect(page).toHaveURL(/\/outfits\/[0-9a-f-]{36}\/edit/)
  await expect(page).not.toHaveURL(new RegExp(row!.id))
  const all = await rows(owner)
  expect(all).toHaveLength(2)
  expect(all.find((r) => r.id === row!.id)!.layers).toBe(3) // the original is untouched
  expect(all.find((r) => r.id !== row!.id)!.layers).toBe(1) // my version: the jeans were removed from Red tee + Blue jeans
})

test('a draft deleted in another tab is not recreated; the work can be saved as a copy', async ({
  page,
  context,
}) => {
  const { owner } = await withGarments(page, 'dr-del')
  await openEditor(page)
  await pickAll(page, [NAMES[0]!, NAMES[1]!])
  await saved(page)
  const [row] = await rows(owner)

  const other = await context.newPage()
  await other.goto(`/outfits/${row!.id}/edit`)
  await other.getByRole('button', { name: 'Delete outfit' }).click()
  await expect(other).toHaveURL(/\/outfits$/)
  expect(await rows(owner)).toHaveLength(0)

  await pickAll(page, [NAMES[2]!])
  await expect(page.getByRole('alert')).toContainText('deleted somewhere else')
  await page.waitForTimeout(2500)
  expect(await rows(owner)).toHaveLength(0) // not resurrected
  await page.getByRole('button', { name: 'Save mine as a copy' }).click()
  await expect(page).toHaveURL(/\/outfits\/[0-9a-f-]{36}\/edit/)
  const [copy] = await rows(owner)
  expect(copy).toMatchObject({ layers: 3 })
  expect(copy!.id).not.toBe(row!.id)
})
