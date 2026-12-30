import { expect, test, type Page } from '@playwright/test'
import { newMember, openWithItems, signIn, userId, withDb } from './helpers'

const cards = (page: Page) => page.getByTestId('grid').locator('button[data-card-id]')
const loadAll = async (page: Page) => {
  for (let i = 0; i < 20; i++) {
    const more = page.getByTestId('load-more')
    if (!(await more.isVisible())) return
    const before = await cards(page).count()
    await more.click()
    await expect.poll(() => cards(page).count()).toBeGreaterThan(before)
  }
}

test.describe('150 items: filter, load more, inspect, return', () => {
  test('keeps filters, loaded batches, selection and scroll after the grid has been unmounted', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 700 })
    const who = await newMember('browse150')
    await openWithItems(page, who, 150, { batch: 25 })
    await expect(cards(page)).toHaveCount(25)
    await expect(page.getByTestId('count')).toHaveText('25 items loaded')

    // Spring OR summer, AND favorites-excluded is not a thing: use two groups, seasons and category.
    await page.getByRole('button', { name: 'Filters' }).click()
    await page.getByLabel('Spring').check()
    await page.getByLabel('Summer').check()
    await page.getByRole('button', { name: 'Show results' }).click()
    await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeVisible()
    const expected = await withDb(async (db) =>
      Number(
        (
          await db.query(
            `select count(*) from public.clothing_items where owner = $1 and seasons && array['spring','summer'] and archived_at is null`,
            [await userId(who.email)],
          )
        ).rows[0].count,
      ),
    )
    expect(expected).toBe(75)
    await expect(cards(page)).toHaveCount(25)
    await loadAll(page)
    await expect(cards(page)).toHaveCount(expected)
    const ids = await cards(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-card-id')))
    expect(new Set(ids).size).toBe(expected) // no duplicates across pages

    // select two items, then scroll down
    await page.getByRole('button', { name: 'Select', exact: true }).click()
    const first = cards(page).nth(0)
    const deep = cards(page).nth(60)
    await first.click()
    await deep.scrollIntoViewIfNeeded()
    await deep.click()
    await expect(page.getByTestId('bulk-bar').getByRole('status')).toHaveText('2 selected')
    await page.evaluate(() => window.scrollBy(0, 30))
    const y = await page.evaluate(() => window.scrollY)
    expect(y).toBeGreaterThan(1000)
    const selectedIds = await cards(page).evaluateAll((els) =>
      els.filter((e) => e.getAttribute('aria-pressed') === 'true').map((e) => e.getAttribute('data-card-id')),
    )
    expect(selectedIds).toHaveLength(2)

    // leave: the grid unmounts completely
    await page.getByRole('link', { name: 'Profile' }).click()
    await expect(page.getByRole('heading', { name: 'Profile', level: 1 })).toBeVisible()
    await expect(page.getByTestId('grid')).toHaveCount(0)
    await page.getByRole('link', { name: 'Clothes' }).click()

    // same filter, same batches, same selection, same scroll
    await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeVisible()
    await expect(cards(page)).toHaveCount(expected)
    await expect(page.getByTestId('bulk-bar').getByRole('status')).toHaveText('2 selected')
    const after = await cards(page).evaluateAll((els) =>
      els.filter((e) => e.getAttribute('aria-pressed') === 'true').map((e) => e.getAttribute('data-card-id')),
    )
    expect(after.sort()).toEqual(selectedIds.sort())
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y - 40)
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThan(40)

    // inspect one and come back via Back
    await page.getByRole('button', { name: 'Done', pressed: true }).click()
    const card = cards(page).nth(60)
    await card.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(card).toBeFocused()
    await expect(cards(page)).toHaveCount(expected)
  })

  test('sorts by name both ways and ties never duplicate or drop an item across pages', async ({ page }) => {
    const who = await newMember('sorts')
    await openWithItems(page, who, 150, { name: (n) => `Same ${n % 6}`, batch: 25 })
    for (const sort of ['Name A–Z', 'Name Z–A', 'Recently changed', 'Newest added']) {
      await page.getByLabel('Sort').selectOption({ label: sort })
      await expect(cards(page)).toHaveCount(25)
      await loadAll(page)
      await expect(cards(page)).toHaveCount(150)
      const ids = await cards(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-card-id')))
      expect(new Set(ids).size, sort).toBe(150)
    }
  })
})

test('common color filters use named swatches and still combine with seasons', async ({ page }) => {
  const who = await newMember('colorfilters')
  await openWithItems(page, who, 4, {
    beforeReload: (owner) =>
      withDb(async (db) => {
        await db.query(
          `with fixture(name, color, season) as (
             values ('Item 001', 'blue', 'spring'), ('Item 002', 'multicolor', 'spring'),
                    ('Item 003', 'blue', 'summer'), ('Item 004', 'red', 'spring')
           ), updated as (
             update public.clothing_items as item
             set seasons = array[fixture.season]
             from fixture
             where item.owner = $1 and item.name = fixture.name
             returning item.owner, item.id, fixture.color
           )
           insert into public.clothing_colors (owner, item_id, palette_key)
           select owner, id, color from updated`,
          [owner],
        )
      }),
  })
  await expect(cards(page)).toHaveCount(4)

  const openFilters = () => page.getByRole('button', { name: /^Filters(?: \(\d+\))?$/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Filters' })
  const showResults = () => dialog.getByRole('button', { name: 'Show results' }).click()
  const color = (name: string) => dialog.getByRole('checkbox', { name, exact: true })
  await openFilters()
  for (const name of ['Blue', 'Multicolor']) {
    const checkbox = color(name)
    const option = dialog.getByTitle(name, { exact: true })
    const swatch = option.locator('input[type="checkbox"] + span[aria-hidden="true"]')
    await expect(checkbox).toBeVisible()
    await expect(checkbox).not.toBeChecked()
    await expect(option.getByRole('checkbox', { name, exact: true })).toBeVisible()
    await expect(option.getByText(name, { exact: true })).toHaveCSS('clip-path', /^inset\(50%/)
    await expect(swatch).toBeVisible()
    const swatchBox = (await swatch.boundingBox())!
    const checkboxBox = (await checkbox.boundingBox())!
    expect(swatchBox.width).toBe(swatchBox.height)
    expect(swatchBox.x).toBeGreaterThanOrEqual(checkboxBox.x + checkboxBox.width)
    await expect(swatch).toHaveClass(name === 'Blue' ? /\brounded-sm\b/ : /\brounded-full\b/)
    await expect(swatch).toHaveCSS('background-image', name === 'Blue' ? 'none' : /^conic-gradient\(/)
    if (name === 'Blue') await expect(swatch).toHaveCSS('background-color', 'rgb(47, 116, 208)')
  }

  const expectItems = async (...numbers: string[]) => {
    await expect(cards(page)).toHaveCount(numbers.length)
    for (const number of numbers) {
      await expect(cards(page).and(page.getByRole('button', { name: `Open Item ${number}` }))).toBeVisible()
    }
  }
  await color('Blue').check()
  await showResults()
  await expectItems('001', '003')

  await openFilters()
  await expect(color('Blue')).toBeChecked()
  await color('Multicolor').check()
  await showResults()
  await expectItems('001', '002', '003')

  await openFilters()
  await dialog.getByRole('checkbox', { name: 'Spring', exact: true }).check()
  await showResults()
  await expectItems('001', '002')

  await openFilters()
  await dialog.getByRole('button', { name: 'Reset filters', exact: true }).click()
  await expect(color('Blue')).not.toBeChecked()
  await expect(color('Multicolor')).not.toBeChecked()
  await showResults()
  await expectItems('001', '002', '003', '004')
})

test('rapid filter changes: a slow response of an old filter never shows or appends', async ({ page }) => {
  const who = await newMember('rapid')
  const { owner } = await openWithItems(page, who, 100, { batch: 25 })
  await expect(cards(page)).toHaveCount(25)
  // the favorites-only response is held back
  let release!: () => void
  const held = new Promise<void>((r) => (release = r))
  await page.route('**/rest/v1/rpc/list_items', async (route) => {
    if ((route.request().postData() ?? '').includes('"p_favorite":true')) await held
    await route.continue().catch(() => undefined)
  })
  await page.getByRole('button', { name: 'Filters' }).click()
  await page.getByLabel('Favorites only').check() // slow request starts
  await page.getByLabel('Favorites only').uncheck()
  await page.getByLabel('Spring').check() // fast request
  await page.getByRole('button', { name: 'Show results' }).click()
  await expect(cards(page).first()).toBeVisible()
  release()
  await page.waitForTimeout(500)
  await loadAll(page)
  const spring = await withDb(async (db) =>
    (
      await db.query(`select id from public.clothing_items where owner = $1 and seasons && array['spring']`, [
        owner,
      ])
    ).rows.map((r) => r.id as string),
  )
  const shown = await cards(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-card-id')!))
  expect(shown.sort()).toEqual(spring.sort())
})

test.describe('dialog history and focus on real items', () => {
  test('Back closes the dialog, restores focus to the card and keeps the grid and scroll', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 700 })
    const who = await newMember('dialog')
    await openWithItems(page, who, 60, { batch: 100 })
    await expect(cards(page)).toHaveCount(60)
    const card = page.getByRole('button', { name: 'Open Item 030' })
    await card.scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollBy(0, 40))
    const before = await page.evaluate(() => window.scrollY)
    expect(before).toBeGreaterThan(200)
    await card.click()
    const dialog = page.getByRole('dialog', { name: 'Item 030' })
    await expect(dialog).toBeVisible()
    await expect(page).toHaveURL(/item=/)
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true)
    await page.goBack()
    await expect(dialog).toBeHidden()
    await expect(page).not.toHaveURL(/item=/)
    await expect(card).toBeFocused()
    expect(await page.evaluate(() => window.scrollY)).toBe(before)
    await expect(cards(page)).toHaveCount(60)
  })

  test('Escape and the close button also close it and return focus', async ({ page }) => {
    const who = await newMember('esc')
    await openWithItems(page, who, 10)
    const card = page.getByRole('button', { name: 'Open Item 005' })
    await card.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect
      .poll(() =>
        page
          .getByRole('dialog')
          .locator('img')
          .evaluate((i: HTMLImageElement) => i.naturalWidth),
      )
      .toBeGreaterThan(0) // the main image loads in the detail
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(card).toBeFocused()
    await card.click()
    await page.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(card).toBeFocused()
  })

  test('a deep link to a missing item shows a not-found dialog and closing stays in the app', async ({
    page,
  }) => {
    await signIn(page, await newMember('deep'))
    await expect(page.getByRole('navigation')).toBeVisible()
    await page.goto('/clothes?item=00000000-0000-4000-8000-000000000000')
    await expect(page.getByRole('dialog')).toContainText('This item no longer exists.')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page).toHaveURL(/\/clothes$/)
  })

  test('a malformed item id is also just "not found"', async ({ page }) => {
    await signIn(page, await newMember('deep2'))
    await expect(page.getByRole('navigation')).toBeVisible()
    await page.goto('/clothes?item=does-not-exist')
    await expect(page.getByRole('dialog')).toContainText('This item no longer exists.')
  })
})

test('grid columns follow the saved per-device preference', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  const who = await newMember('cols')
  await openWithItems(page, who, 12)
  await expect(cards(page).first()).toBeVisible()
  // the thumbnail really arrived through the private bucket and decoded (not just an empty grey box)
  await expect
    .poll(() =>
      page
        .locator('[data-testid="grid"] img')
        .first()
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBeGreaterThan(0)
  const cols = () =>
    page.getByTestId('grid').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
  expect(await cols()).toBe(2)
  await page.getByRole('link', { name: 'Profile' }).click()
  await page.getByLabel('Phone').fill('3')
  await expect(page.getByRole('status')).toHaveText('Saved')
  await page.getByRole('link', { name: 'Clothes' }).click()
  expect(await cols()).toBe(3)
  await page.setViewportSize({ width: 1200, height: 700 })
  await expect.poll(cols).toBe(6)
})

test('edit: tags, size, seasons and a stale save that explains itself', async ({ page }) => {
  const who = await newMember('edit')
  const { owner } = await openWithItems(page, who, 3)
  await page.getByRole('button', { name: 'Open Item 002' }).click()
  await page.getByRole('link', { name: 'Edit' }).click()
  await expect(page.getByRole('heading', { name: 'Edit item' })).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Linen shirt')
  await page.getByLabel('Add a tag').first().fill('linen')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Remove tag linen' })).toBeVisible()
  await page.getByLabel('Size').fill('M')
  await page.getByLabel('Brand').fill('Acme')
  await page.getByLabel('Winter').check()
  // Common colors are swatches: the name is the tooltip and accessible name, not visible text.
  await expect(page.getByTitle('Blue', { exact: true })).toBeVisible()
  await page.getByLabel('Blue', { exact: true }).check()
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page).toHaveURL(/\/clothes$/)
  const row = await withDb(
    async (db) =>
      (
        await db.query(
          `select name, size, brand, seasons, revision from public.clothing_items where owner = $1 and name = 'Linen shirt'`,
          [owner],
        )
      ).rows[0],
  )
  expect(row).toMatchObject({ name: 'Linen shirt', size: 'M', brand: 'Acme' })
  expect(row.seasons).toContain('winter')
  expect(row.revision).toBe(2)
  // search finds it by tag label and by brand
  await page.getByLabel('Search').fill('acme')
  await expect(cards(page)).toHaveCount(1)
  await page.getByLabel('Search').fill('LINEN')
  await expect(cards(page)).toHaveCount(1)
  await page.getByLabel('Search').fill('%')
  await expect(page.getByText('Nothing matches')).toBeVisible() // a literal percent is not a wildcard

  // a second session changes the item while this form is open
  await page.getByLabel('Search').fill('')
  await page.getByRole('button', { name: 'Open Linen shirt' }).click()
  await page.getByRole('link', { name: 'Edit' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Mine')
  await withDb(
    async (db) =>
      void (await db.query(
        `update public.clothing_items set name = 'Theirs' where owner = $1 and name = 'Linen shirt'`,
        [owner],
      )),
  )
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toContainText('changed elsewhere')
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Theirs')
  await page.getByLabel('Name', { exact: true }).fill('Merged')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page).toHaveURL(/\/clothes$/)
  expect(
    await withDb(
      async (db) =>
        (
          await db.query(
            `select count(*)::int c from public.clothing_items where owner = $1 and name = 'Merged'`,
            [owner],
          )
        ).rows[0].c,
    ),
  ).toBe(1)
})

test('bulk: favorite, archive and restore, add and remove a tag; unselected items stay unchanged', async ({
  page,
}) => {
  const who = await newMember('bulk')
  const { owner } = await openWithItems(page, who, 12, {
    beforeReload: (o) =>
      withDb(
        async (db) =>
          void (await db.query(`insert into public.tags (owner, label) values ($1, 'Work'), ($1, 'Party')`, [
            o,
          ])),
      ),
  })
  await expect(cards(page)).toHaveCount(12)
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  for (const n of ['001', '002', '003']) await page.getByRole('button', { name: `Select Item ${n}` }).click()
  const bar = page.getByTestId('bulk-bar')
  await bar.getByLabel('Add tag…').selectOption({ label: 'Work' })
  await expect(page.getByRole('status').filter({ hasText: 'Updated 3 items.' })).toBeVisible()
  const joined = () =>
    withDb(
      async (db) =>
        (await db.query(`select count(*)::int c from public.clothing_tags where owner = $1`, [owner])).rows[0]
          .c as number,
    )
  expect(await joined()).toBe(3)
  await page.getByRole('button', { name: 'Select Item 001' }).click() // the first bulk cleared the selection
  await bar.getByLabel('Remove tag…').selectOption({ label: 'Work' })
  await expect(page.getByRole('status').filter({ hasText: 'Updated 1 item.' })).toBeVisible()
  expect(await joined()).toBe(2) // only item 001's join row went
  await page.getByRole('button', { name: 'Select Item 002' }).click()
  await page.getByRole('button', { name: 'Select Item 004' }).click()
  await page.getByRole('button', { name: 'Select Item 005' }).click()
  await bar.getByRole('button', { name: 'Archive' }).click()
  await expect(cards(page)).toHaveCount(9)
  await page.getByRole('button', { name: 'Done', pressed: true }).click()
  await page.getByLabel('View').selectOption('archive')
  await expect(cards(page)).toHaveCount(3)
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await page.getByRole('button', { name: 'Select Item 004' }).click()
  await page.getByTestId('bulk-bar').getByRole('button', { name: 'Restore' }).click()
  await expect(cards(page)).toHaveCount(2)
  const archived = await withDb(
    async (db) =>
      (
        await db.query(
          `select count(*)::int c from public.clothing_items where owner = $1 and archived_at is not null`,
          [owner],
        )
      ).rows[0].c as number,
  )
  expect(archived).toBe(2)
})

test('bulk with an item deleted elsewhere changes nothing and says so', async ({ page }) => {
  const who = await newMember('bulkgone')
  const { owner } = await openWithItems(page, who, 6)
  await expect(cards(page)).toHaveCount(6)
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await page.getByRole('button', { name: 'Select Item 001' }).click()
  await page.getByRole('button', { name: 'Select Item 002' }).click()
  await withDb(
    async (db) =>
      void (await db.query(`delete from public.clothing_items where owner = $1 and name = 'Item 002'`, [
        owner,
      ])),
  )
  await page.getByTestId('bulk-bar').getByRole('button', { name: 'Favorite', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Nothing was changed')
  const fav = await withDb(
    async (db) =>
      (
        await db.query(`select favorite from public.clothing_items where owner = $1 and name = 'Item 001'`, [
          owner,
        ])
      ).rows[0].favorite,
  )
  expect(fav).toBe(false)
})

test('identity hygiene: another member signing in sees none of the previous filters or selection', async ({
  page,
}) => {
  const a = await newMember('hyga')
  await openWithItems(page, a, 8)
  await expect(cards(page)).toHaveCount(8)
  await page.getByLabel('Search').fill('Item')
  await page.getByRole('button', { name: 'Filters' }).click()
  await page.getByLabel('Spring').check()
  await page.getByRole('button', { name: 'Show results' }).click()
  await expect(cards(page)).toHaveCount(2) // the filter is applied; Select applies the search text if its pause is still running
  await page.getByRole('button', { name: 'Select', exact: true }).click()
  await cards(page).first().click()
  await expect(page.getByTestId('bulk-bar').getByRole('status')).toHaveText('1 selected')
  await page.getByRole('link', { name: 'Profile' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  const b = await newMember('hygb')
  await page.getByLabel(/test email/i).fill(b.email)
  await page.getByLabel(/test password/i).fill(b.password)
  await page.getByRole('button', { name: /test sign in/i }).click()
  await page.getByRole('link', { name: 'Clothes' }).click()
  // nothing of A's items, filters, search text or selection is visible to B
  await expect(page.getByText('Your closet is empty')).toBeVisible()
  await expect(cards(page)).toHaveCount(0)
  await expect(page.getByLabel('Search')).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeVisible()
  await expect(page.getByTestId('bulk-bar')).toHaveCount(0)
})
