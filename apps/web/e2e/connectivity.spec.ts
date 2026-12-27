import { expect, test } from '@playwright/test'
import { NAMES, openEditor, pickAll, withGarments } from './editor-helpers'
import { newMember, openWithItems, withDb } from './helpers'

test('after sign-out, Back shows nothing private and makes no private request', async ({ page }) => {
  test.setTimeout(90_000)
  const secret = 'Zebra-print trench'
  const me = await newMember('conn-back')
  await openWithItems(page, me, 3, {
    name: () => secret,
    beforeReload: (owner) =>
      withDb(
        async (db) =>
          void (await db.query(
            "update public.user_settings set card_mode = 'image_name' where user_id = $1",
            [owner],
          )),
      ),
  })
  await page.goto('/clothes')
  await expect(page.getByText(secret).first()).toBeVisible()
  await page.goto('/outfits')
  await page.goto('/profile')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByLabel(/test email/i)).toBeVisible()

  const privateRequests: string[] = []
  page.on('request', (r) => {
    if (/\/rest\/v1\/|\/storage\/v1\/object|\/functions\/v1\//.test(r.url())) privateRequests.push(r.url())
  })
  for (let step = 0; step < 2; step++) {
    await page.goBack()
    await expect(page.getByLabel(/test email/i)).toBeVisible() // the gate, whatever page Back returns to
    await expect(page.locator('body')).not.toContainText(secret)
    await expect(page.locator('body')).not.toContainText(me.email)
  }
  expect(privateRequests).toEqual([])
})

test('a save interrupted by losing the connection is kept on screen and completes once, without duplicates, on reconnect', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(120_000)
  const { owner } = await withGarments(page, 'conn-save')
  if (testInfo.project.name === 'pwa') {
    // the installed-app case: the service worker is controlling the page while the save is interrupted
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  }
  const rows = () =>
    withDb(
      async (db) =>
        (
          await db.query(
            `select o.id, o.revision, v.title from public.outfits o join public.outfit_versions v on v.outfit = o.id and v.kind = 'draft' where o.owner = $1`,
            [owner],
          )
        ).rows as { id: string; revision: number; title: string | null }[],
    )
  const status = page.getByTestId('save-status')
  await openEditor(page)
  await pickAll(page, [NAMES[0]!])
  await expect(status).toHaveAttribute('data-status', 'clean', { timeout: 15_000 })
  const [before] = await rows()
  expect(before).toBeTruthy()

  await context.setOffline(true)
  await expect(page.getByTestId('offline-notice')).toBeVisible()
  await page.getByRole('textbox', { name: 'Name' }).fill('Written offline')
  await expect(status).toHaveAttribute('data-status', /dirty|retrying/, { timeout: 20_000 }) // unsaved, and said so
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Written offline') // nothing lost on screen
  const during = await rows()
  expect(during).toHaveLength(1)
  expect(during[0]!.title).not.toBe('Written offline')

  await context.setOffline(false)
  await expect(status).toHaveAttribute('data-status', 'clean', { timeout: 60_000 })
  const after = await rows()
  expect(after).toHaveLength(1) // no second outfit
  expect(after[0]).toMatchObject({ id: before!.id, title: 'Written offline', revision: before!.revision + 1 }) // one new revision, not several
})
