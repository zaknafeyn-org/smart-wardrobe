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

test('archive a garment used twice, then delete it permanently: exactly the emptied outfit goes', async ({
  page,
}) => {
  test.setTimeout(240_000)
  const { owner } = await withGarments(page, 'purge')
  await publish(page, 'Just the tee', [NAMES[0]!])
  await publish(page, 'Tee, jeans and coat', [NAMES[0]!, NAMES[1]!, NAMES[2]!])
  const ids = await withDb(
    async (db) =>
      Object.fromEntries(
        (await db.query('select id, name from public.clothing_items where owner = $1', [owner])).rows.map(
          (r: { id: string; name: string }) => [r.name, r.id],
        ),
      ) as Record<string, string>,
  )

  // an active garment cannot be deleted permanently: there is no such action on it
  await page.goto('/clothes')
  await page.getByRole('button', { name: `Open ${NAMES[0]}` }).click()
  await expect(page.getByRole('button', { name: 'Delete permanently' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Archive', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Restore' })).toBeVisible() // now archived
  await page.getByRole('button', { name: 'Delete permanently' }).click()

  const dialog = page.getByTestId('purge-dialog')
  await expect(dialog.getByRole('region', { name: /will be deleted/ })).toContainText('Just the tee')
  await expect(dialog.getByRole('region', { name: /lose this layer/ })).toContainText('Tee, jeans and coat')
  await expect(dialog.getByRole('region', { name: /lose this layer/ })).toContainText('2 layers remain')
  const go = dialog.getByRole('button', { name: 'Delete permanently' })
  await expect(go).toBeDisabled() // explicit confirmation first

  // something changes while the dialog is open: the purge stops and asks again
  await withDb(async (db) => {
    await db.query('update public.outfits set revision = revision + 1 where owner = $1', [owner])
  })
  await dialog.getByLabel('I understand this cannot be undone').check()
  await go.click()
  await expect(page.getByTestId('purge-changed')).toBeVisible()
  await expect(go).toBeDisabled()
  const still = await withDb(
    async (db) =>
      (await db.query('select count(*)::int as n from public.clothing_items where id = $1', [ids[NAMES[0]!]]))
        .rows[0].n as number,
  )
  expect(still).toBe(1)

  await dialog.getByLabel('I understand this cannot be undone').check()
  await go.click()
  await expect(page.getByTestId('purge-dialog')).toHaveCount(0)

  const after = await withDb(
    async (db) =>
      (
        await db.query(
          `select o.id, v.title,
              (select string_agg(i.clothing_id::text || ':' || i.z, ',' order by i.z) from public.outfit_items i where i.version = v.id) as layers,
              (select outfit_count from public.usage where user_id = o.owner) as outfit_count,
              (select item_count from public.usage where user_id = o.owner) as item_count
           from public.outfits o join public.outfit_versions v on v.outfit = o.id where o.owner = $1`,
          [owner],
        )
      ).rows as { title: string; layers: string; outfit_count: number; item_count: number }[],
  )
  expect(after).toHaveLength(1)
  expect(after[0]).toMatchObject({
    title: 'Tee, jeans and coat',
    layers: `${ids[NAMES[1]!]}:0,${ids[NAMES[2]!]}:1`,
    outfit_count: 1,
    item_count: 2,
  })
  const gone = await withDb(
    async (db) =>
      (
        await db.query(
          "select count(*)::int as n from public.image_assets where owner = $1 and state = 'pending_delete'",
          [owner],
        )
      ).rows[0].n as number,
  )
  expect(gone).toBeGreaterThanOrEqual(2) // the garment image and the deleted outfit's preview wait for cleanup

  await page.goto('/outfits')
  const grid = page.getByTestId('outfit-grid')
  await expect(grid.getByRole('link', { name: /Tee, jeans and coat/ })).toContainText('2 layers')
  await expect(grid.getByRole('link', { name: /Just the tee/ })).toHaveCount(0)
  // its preview showed the removed garment: it is marked outdated and redrawn without the layer
  await expect(grid.getByRole('link', { name: /Tee, jeans and coat/ })).not.toContainText(
    'Preview outdated',
    { timeout: 60_000 },
  )
})
