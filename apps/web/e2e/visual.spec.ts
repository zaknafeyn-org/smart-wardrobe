import { expect, test } from '@playwright/test'
import { newMember, signIn } from './helpers'

// Visual baselines are rendered on macOS; skipped on CI until Linux baselines are generated.
test.skip(!!process.env.CI, 'screenshot baselines are macOS-only for now')
test.use({ viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' })

for (const lang of ['en', 'uk', 'fr'] as const) {
  test(`shell screenshot fixture: ${lang}`, async ({ page }) => {
    await signIn(page, await newMember(`shot${lang}`))
    await page.getByRole('link', { name: 'Profile' }).click()
    await page.getByLabel('Language').selectOption(lang)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await page.getByTestId('tabbar').locator('a').nth(2).click() // Collections: stable, data-free screen
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page).toHaveScreenshot(`collections-${lang}-320.png`, { animations: 'disabled' })
  })
}
