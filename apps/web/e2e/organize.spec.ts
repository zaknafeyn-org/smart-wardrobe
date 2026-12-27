import { expect, test, type Page } from '@playwright/test'
import { newMember, signIn, userId, withDb } from './helpers'

const open = async (page: Page, who: { email: string; password: string }, path = '/profile/categories') => {
  await signIn(page, who)
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  await page.goto(path)
}
const names = (page: Page) =>
  page
    .locator('li[data-category] > div > span')
    .evaluateAll((els) => els.map((e) => e.firstChild?.textContent))

test('first sign-in seeds the translated default taxonomy exactly once', async ({ page }) => {
  const who = await newMember('seed')
  await open(page, who)
  await expect(page.locator('li[data-category]')).toHaveCount(10)
  expect(await names(page)).toEqual([
    'Tops',
    'Bottoms',
    'Dresses & Jumpsuits',
    'Outerwear',
    'Shoes',
    'Bags',
    'Accessories',
    'Swimwear',
    'Underwear',
    'Jewelry',
  ])
  await expect(page.getByRole('list', { name: 'Children of Tops' }).locator('> li')).toHaveCount(6) // 5 + the add-child form
  await page.reload()
  await expect(page.locator('li[data-category]')).toHaveCount(10)
})

test('custom names stay as typed across languages; reset restores the translated default', async ({
  page,
}) => {
  const who = await newMember('rename')
  await open(page, who)
  await page.getByRole('button', { name: 'Rename Tops' }).click()
  await page.getByLabel('Name', { exact: true }).fill('My tops')
  await page.locator('li[data-category="tops"] > form').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('li[data-category="tops"]')).toContainText('My tops')

  await page.goto('/profile')
  await page.getByLabel('Language').selectOption('fr')
  await page.goto('/profile/categories')
  await expect(page.locator('li[data-category="tops"]')).toContainText('My tops') // custom text untouched
  await expect(page.locator('li[data-category="bottoms"]')).toContainText('Bas') // default translates
  await page.getByRole('button', { name: 'Rétablir le nom par défaut de My tops' }).click()
  await expect(page.locator('li[data-category="tops"]')).toContainText('Hauts')
})

test('duplicate names are refused, including a clash with the translated default', async ({ page }) => {
  const who = await newMember('dupe')
  await open(page, who)
  const add = page.getByLabel('New category name')
  await add.fill('Capes')
  await add.press('Enter')
  await expect(page.locator('li[data-category="Capes"]')).toBeVisible()
  await add.fill('  capes ')
  await add.press('Enter')
  await expect(page.getByRole('alert')).toContainText('already has that name')
  await add.fill('TOPS') // clashes with the English default of a seeded row (client-side, ADR 0011)
  await add.press('Enter')
  await expect(page.getByRole('alert')).toContainText('already has that name')
  await expect(page.locator('li[data-category]')).toHaveCount(11)
})

test('reorder with buttons announces, persists, and blocks the edges', async ({ page }) => {
  const who = await newMember('order')
  await open(page, who)
  await expect(page.getByRole('button', { name: 'Move Tops up' })).toBeDisabled()
  await page.getByRole('button', { name: 'Move Bottoms up' }).click()
  await expect(page.getByRole('status')).toHaveText('Bottoms moved to position 1 of 10')
  expect((await names(page)).slice(0, 2)).toEqual(['Bottoms', 'Tops'])
  await page.reload()
  await expect(page.locator('li[data-category]')).toHaveCount(10)
  expect((await names(page)).slice(0, 2)).toEqual(['Bottoms', 'Tops'])
  await expect(page.getByRole('button', { name: 'Move Jewelry down' })).toBeDisabled()
  // keyboard only: focus the button and activate it
  await page.getByRole('button', { name: 'Move Tops down' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText('Tops moved to position 3 of 10')
})

test('removing an empty default is immediate and never comes back', async ({ page }) => {
  const who = await newMember('empty')
  await open(page, who)
  await page.getByRole('button', { name: 'Remove Jewelry' }).click()
  await expect(page.getByRole('dialog')).toContainText('Nothing is filed here')
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.locator('li[data-category]')).toHaveCount(9)
  await page.getByRole('link', { name: 'Profile' }).last().click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByLabel(/test email/i).fill(who.email)
  await page.getByLabel(/test password/i).fill(who.password)
  await page.getByRole('button', { name: /test sign in/i }).click()
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  await page.goto('/profile/categories')
  await expect(page.locator('li[data-category]')).toHaveCount(9)
})

test('a populated category needs a destination and moves active and archived items together', async ({
  page,
}) => {
  const who = await newMember('populated')
  await signIn(page, who) // first sign-in activates the account and seeds the taxonomy
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  const id = await userId(who.email)
  await withDb(async (db) => {
    const r = await db.query(
      `select c.id cat, s.id sub, c2.id bottoms from public.categories c
       join public.subcategories s on s.parent_id = c.id and s.owner = c.owner and s.seed_key = 'shirts'
       join public.categories c2 on c2.owner = c.owner and c2.seed_key = 'bottoms'
       where c.owner = $1 and c.seed_key = 'tops'`,
      [id],
    )
    const { cat, sub } = r.rows[0]
    await db.query(
      'insert into public.clothing_items (owner, category_id, subcategory_id, archived_at) values ($1,$2,$3,null), ($1,$2,$3,now())',
      [id, cat, sub],
    )
  })
  await page.goto('/profile/categories')
  await expect(page.locator('li[data-category="tops"] > div').first()).toContainText('(2)')
  await page.getByRole('button', { name: 'Remove Tops' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('2 items are filed here, including archived ones')
  const confirm = dialog.getByRole('button', { name: 'Move items and remove' })
  await expect(confirm).toBeDisabled() // no destination chosen yet
  await dialog.getByLabel('Move items to').selectOption({ label: 'Bottoms' })
  await dialog.getByLabel('Child (optional)').selectOption({ label: 'Jeans' })
  await confirm.click()
  await expect(page.locator('li[data-category="tops"]')).toHaveCount(0)
  await expect(page.locator('li[data-category="bottoms"] > div').first()).toContainText('(2)')
  const moved = await withDb(
    async (db) =>
      (
        await db.query(
          `select count(*)::int n, count(*) filter (where archived_at is not null)::int arch from public.clothing_items i
     join public.subcategories s on s.id = i.subcategory_id where i.owner = $1 and s.seed_key = 'jeans'`,
          [id],
        )
      ).rows[0],
  )
  expect(moved).toEqual({ n: 2, arch: 1 })
})

test('removing a child can place items directly under its parent', async ({ page }) => {
  const who = await newMember('child')
  await signIn(page, who)
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  const id = await userId(who.email)
  await withDb(async (db) => {
    const { rows } = await db.query(
      `select c.id cat, s.id sub from public.categories c join public.subcategories s on s.parent_id = c.id and s.owner = c.owner and s.seed_key = 'sneakers' where c.owner = $1`,
      [id],
    )
    await db.query(
      'insert into public.clothing_items (owner, category_id, subcategory_id) values ($1,$2,$3)',
      [id, rows[0].cat, rows[0].sub],
    )
  })
  await page.goto('/profile/categories')
  await page.getByRole('button', { name: 'Remove Sneakers' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Move items to').selectOption({ label: 'Shoes' })
  await dialog.getByRole('button', { name: 'Move items and remove' }).click()
  await expect(page.getByRole('list', { name: 'Children of Shoes' })).not.toContainText('Sneakers')
  const row = await withDb(
    async (db) =>
      (await db.query('select subcategory_id from public.clothing_items where owner = $1', [id])).rows[0],
  )
  expect(row.subcategory_id).toBeNull()
})

test('dictionaries: add, normalized duplicates, rename, color hex validation, delete', async ({ page }) => {
  const who = await newMember('dict')
  await open(page, who, '/profile/dictionaries')
  const tag = page.getByLabel('Tags: Name')
  await tag.fill('Linen')
  await tag.press('Enter')
  await expect(page.getByText('Linen', { exact: true })).toBeVisible()
  await tag.fill('  linen')
  await tag.press('Enter')
  await expect(page.locator('section[aria-labelledby="dict-tags"]').getByRole('alert')).toContainText(
    'already exists',
  )
  await page.getByRole('button', { name: 'Rename Linen' }).click()
  await page.getByLabel('Tags: Name').nth(1).fill('Wool')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Wool', { exact: true })).toBeVisible()
  await page.getByLabel('Colors: Name').fill('Teal')
  await page.getByLabel(/Color code/).fill('teal')
  await page.getByRole('button', { name: 'Add' }).nth(2).click()
  await expect(page.locator('section[aria-labelledby="dict-colors"]').getByRole('alert')).toContainText(
    '#RRGGBB',
  )
  await page.getByLabel(/Color code/).fill('#008080')
  await page.getByRole('button', { name: 'Add' }).nth(2).click()
  await expect(page.getByText('#008080')).toBeVisible()
  await page.getByRole('button', { name: 'Delete Wool' }).click()
  await expect(page.getByText('Wool', { exact: true })).toHaveCount(0)
})

for (const lang of ['uk', 'fr'] as const) {
  test(`at 320 px the ${lang} category screen has no horizontal overflow and 44 px targets`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    const who = await newMember(`w320c${lang}`)
    await signIn(page, who)
    await page.getByRole('link', { name: 'Profile' }).click()
    await page.getByLabel('Language').selectOption(lang)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await page.goto('/profile/categories')
    await expect(page.locator('li[data-category]')).toHaveCount(10)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    const small = await page.$$eval('main button, section button, section a, button[aria-label]', (els) =>
      els
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return r.width > 0 && (r.height < 43.5 || r.width < 43.5)
        })
        .map((e) => e.getAttribute('aria-label') ?? e.textContent),
    )
    expect(small).toEqual([])
  })
}
