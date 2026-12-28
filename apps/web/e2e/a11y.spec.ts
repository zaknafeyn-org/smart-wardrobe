import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { NAMES, openEditor, pickAll, withGarments } from './editor-helpers'
import { makePng, newMember, openWithItems, signIn, withDb } from './helpers'

/** Serious and critical WCAG 2.1 A/AA findings on the page as it is now. */
async function scan(page: Page, where: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  const brief = bad.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(' '))
        .join(' | ')}`,
  )
  expect(brief, where).toEqual([])
}

test('signed-out screens: sign-in, public link and goodbye', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByLabel(/test email/i)).toBeVisible()
  await scan(page, 'sign-in')
  await page.goto('/share#' + 'A'.repeat(43))
  await expect(page.getByTestId('share-state')).toBeVisible()
  await scan(page, 'public link, unavailable')
  await page.goto('/goodbye')
  await scan(page, 'goodbye')
})

test('signed-in screens in light and dark', async ({ page }) => {
  test.setTimeout(300_000) // 24 page scans; Firefox needs over a minute even alone
  const me = await newMember('a11y')
  await openWithItems(page, me, 6, {
    beforeReload: (owner) =>
      withDb(
        async (db) =>
          void (await db.query(
            "update public.user_settings set card_mode = 'image_name_category' where user_id = $1",
            [owner],
          )),
      ),
  })
  await withDb((db) =>
    db.query(
      "update public.memberships set role = 'admin' where user_id = (select id from auth.users where email = $1)",
      [me.email],
    ),
  )
  for (const theme of ['light', 'dark'] as const) {
    await withDb((db) =>
      db.query(
        'update public.user_settings set theme = $2 where user_id = (select id from auth.users where email = $1)',
        [me.email, theme],
      ),
    )
    for (const path of [
      '/clothes',
      '/outfits',
      '/collections',
      '/profile',
      '/profile/categories',
      '/profile/dictionaries',
      '/profile/import',
      '/profile/export',
      '/profile/restore',
      '/profile/admin',
      '/profile/delete',
      '/upload',
    ]) {
      await page.goto(path)
      await expect(page.getByTestId('tabbar')).toBeVisible()
      await page.waitForTimeout(400)
      await scan(page, `${path} (${theme})`)
    }
  }
})

test('the clothes dialog and the outfit editor', async ({ page }) => {
  test.setTimeout(120_000)
  await withGarments(page, 'a11y-ed')
  await page.goto('/clothes')
  await page.getByRole('button', { name: `Open ${NAMES[0]}` }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await scan(page, 'item dialog')
  await page.keyboard.press('Escape')
  await openEditor(page)
  await pickAll(page, [NAMES[0]!, NAMES[1]!])
  await page.waitForTimeout(500)
  await scan(page, 'editor')
})

test('keyboard only: the tab bar, the item dialog and its focus return', async ({ page, browserName }) => {
  test.skip(
    browserName === 'webkit',
    'Safari does not Tab to links and buttons unless the user enables it; checked on a real device instead',
  )
  test.setTimeout(90_000)
  await withGarments(page, 'a11y-kb')
  await page.goto('/clothes')
  const card = page.getByRole('button', { name: `Open ${NAMES[0]}` })
  await expect(card).toBeVisible()
  await card.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  // focus is inside the dialog and stays there however far we Tab
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(card).toBeFocused() // back where the user was

  // every tab-bar destination is reachable and operable from the keyboard
  const tabs = page.getByTestId('tabbar').getByRole('link')
  const n = await tabs.count()
  expect(n).toBe(4)
  await tabs.nth(1).focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/outfits/)
  await expect(tabs.nth(1)).toHaveAttribute('aria-current', 'page')
})

test('keyboard only: a layer can be selected and rotated with keys', async ({ page, browserName }) => {
  test.skip(
    browserName === 'webkit',
    'Safari does not Tab to links and buttons unless the user enables it; checked on a real device instead',
  )
  test.setTimeout(90_000)
  await withGarments(page, 'a11y-kb2')
  await openEditor(page)
  await pickAll(page, [NAMES[0]!])
  const layer = page.getByRole('button', { name: /^Select Red tee/ })
  await layer.focus()
  await page.keyboard.press('Enter')
  await expect(layer).toHaveAttribute('aria-pressed', 'true')
  const before = await layer.getAttribute('aria-label')
  await page.keyboard.press(']') // rotate
  await expect.poll(() => layer.getAttribute('aria-label')).not.toBe(before)
})

test('the background offer on the upload screen and in a batch row', async ({ page }) => {
  test.setTimeout(90_000)
  const who = await newMember('a11y-cut')
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  const photo = (w: number) =>
    makePng(w, 200, (x, y) =>
      x > w / 4 && x < (w * 3) / 4 && y > 40 && y < 160 ? [20, 40, 120, 255] : [255, 255, 255, 255],
    )
  await page.goto('/clothes/new')
  await page
    .getByTestId('file-input')
    .setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: photo(160) })
  await expect(page.getByTestId('background-choice')).toHaveAttribute('data-background', 'removed')
  await scan(page, 'upload with the background removed')
  await page.getByRole('button', { name: 'Undo: keep the background' }).click()
  await expect(page.getByTestId('background-choice')).toHaveAttribute('data-background', 'present')
  await scan(page, 'upload with the background kept')
  await page.goto('/clothes/review')
  await page
    .getByTestId('review-files')
    .setInputFiles([{ name: 'r.png', mimeType: 'image/png', buffer: photo(150) }])
  await expect(page.locator('[data-row="r.png"] [data-testid="background-choice"]')).toHaveAttribute(
    'data-background',
    'removed',
  )
  await scan(page, 'review row with the background removed')
  await page.locator('[data-row="r.png"]').getByTestId('cutout-adjust').click()
  await expect(page.getByTestId('cutout-slider')).toBeVisible()
  await scan(page, 'review row with the adjustment panel open')
})

test('the import review with background samples', async ({ page }) => {
  test.setTimeout(90_000)
  const who = await newMember('a11y-imp')
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  const photo = makePng(160, 200, (x, y) =>
    x > 40 && x < 120 && y > 40 && y < 160 ? [20, 40, 120, 255] : [255, 255, 255, 255],
  )
  const zipped = zipSync({
    'manifest.csv': strToU8(
      'image,name,category,subcategory,seasons,tags,size,location,brand,colors,notes,favorite\nimages/a.png,Shirt,Tops,,,,,,,,,\n',
    ),
    'images/a.png': photo,
  })
  await page.goto('/profile/import')
  await page
    .getByTestId('import-file')
    .setInputFiles({ name: 'p.zip', mimeType: 'application/zip', buffer: Buffer.from(zipped) })
  await expect(page.getByTestId('import-samples').locator('li')).toHaveCount(1, { timeout: 30_000 })
  await scan(page, 'import review with a background sample')
})

test('the unavailable notice', async ({ page }) => {
  test.setTimeout(90_000)
  const who = await newMember('a11y-down')
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  await page.route('**/rest/v1/**', (route) => route.abort('connectionrefused'))
  await page.goto('/outfits')
  await expect(page.getByTestId('unavailable-notice')).toBeVisible({ timeout: 20_000 })
  await scan(page, 'unavailable notice')
})
