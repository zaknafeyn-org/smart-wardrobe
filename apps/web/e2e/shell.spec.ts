import { expect, test } from '@playwright/test'
import { newMember, signIn } from './helpers'

test('signed-out visitors see the sign-in screen and nothing private', async ({ page }) => {
  await page.goto('/clothes')
  await expect(page.getByRole('heading', { name: 'Your private wardrobe' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
})

test('an identity that is not on the list sees the pending screen, not the app', async ({ page }) => {
  const who = await newMember('denied', { keepAllowlist: false })
  await signIn(page, who)
  await expect(page.getByRole('heading', { name: 'You are not on the list yet' })).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
})

test('member lands on Clothes with four labeled tabs; Collections is empty', async ({ page }) => {
  await signIn(page, await newMember('tabs'))
  await expect(page).toHaveURL(/\/clothes/)
  const nav = page.getByRole('navigation', { name: 'Main navigation' })
  for (const name of ['Clothes', 'Outfits', 'Collections', 'Profile'])
    await expect(nav.getByRole('link', { name })).toBeVisible()
  await nav.getByRole('link', { name: 'Collections' }).click()
  await expect(page.getByRole('heading', { name: 'Collections are coming' })).toBeVisible()
  await expect(page.getByRole('main').or(page.locator('section')).getByRole('button')).toHaveCount(0)
})

test('display preferences persist across reload and apply language and theme', async ({ page }) => {
  await signIn(page, await newMember('prefs'))
  await page.getByRole('link', { name: 'Profile' }).click()
  await page.getByLabel('Language').selectOption('fr')
  await expect(page.getByRole('heading', { name: 'Profil', level: 1 })).toBeVisible()
  await page.getByLabel('Thème').selectOption('dark')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByLabel('Prénom').fill('Camille')
  await page.getByRole('button', { name: 'Enregistrer les noms' }).click()
  await expect(page.getByRole('status')).toHaveText('Enregistré')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Profil', level: 1 })).toBeVisible()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(page.getByLabel('Prénom')).toHaveValue('Camille')
  await expect(page.getByLabel('E-mail de connexion')).toHaveAttribute('readonly', '')
})

test('identity hygiene: signing out and in as someone else shows none of the previous settings', async ({
  page,
}) => {
  await signIn(page, await newMember('first'))
  await page.getByRole('link', { name: 'Profile' }).click()
  await page.getByLabel('Language').selectOption('uk')
  await page.getByLabel('Тема').selectOption('dark')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: 'Вийти' }).click()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.includes('sb-'))
        .map((k) => localStorage.getItem(k)),
    ),
  ).toEqual([])

  const second = await newMember('second')
  await page.getByLabel(/email|пошта/i).fill(second.email)
  await page.getByLabel(/password|пароль/i).fill(second.password)
  await page.getByRole('button', { name: /sign in|вхід/i }).click()
  await page.getByRole('link', { name: 'Profile' }).click()
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByLabel('Language')).toHaveValue('en')
})

for (const lang of ['en', 'uk', 'fr'] as const) {
  test(`at 320 px every ${lang} tab label fits inside its tab`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await signIn(page, await newMember(`w320${lang}`))
    await page.getByRole('link', { name: 'Profile' }).click()
    await page.getByLabel('Language').selectOption(lang)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    const fits = await page.$$eval('[data-tab-label]', (labels) =>
      labels.map((l) => {
        const tab = l.closest('a')!.getBoundingClientRect()
        const r = document.createRange()
        r.selectNodeContents(l)
        const text = r.getBoundingClientRect()
        return {
          text: l.textContent,
          ok:
            text.left >= tab.left - 0.5 &&
            text.right <= tab.right + 0.5 &&
            l.scrollWidth <= l.clientWidth + 1,
          w: Math.round(text.width),
          tab: Math.round(tab.width),
        }
      }),
    )
    expect(fits.length).toBe(4)
    for (const f of fits) expect(f.ok, JSON.stringify(f)).toBe(true)
    const box = await page.getByTestId('tabbar').locator('a').first().boundingBox()
    expect(box!.height).toBeGreaterThanOrEqual(44)
  })
}
