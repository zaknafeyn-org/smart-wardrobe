import { expect, test } from '@playwright/test'

// Requires the local Supabase stack with seed applied (see scripts/local-env.mjs).
test('seeded backend is reachable from the app shell', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Smart Wardrobe' })).toBeVisible()
  await expect(page.getByTestId('schema-version')).toHaveText('Backend schema: phase-1-baseline')
})
