import { defineConfig, devices } from '@playwright/test'

// Requires the LOCAL Supabase stack; run through scripts/local-env.mjs (pnpm test:e2e).
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  // CI shares one slow machine across three browsers; a test that only passes on a second try is reported as flaky.
  retries: process.env.CI ? 1 : 0,
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002 } },
  // Screenshot baselines are macOS-rendered; CI (Linux) skips them until Linux baselines exist.
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
  webServer: [
    {
      command: 'pnpm exec vite --port 5174 --strictPort',
      url: 'http://localhost:5174',
      reuseExistingServer: false,
      env: { VITE_TEST_LOGIN: '1' },
    },
    {
      // A built bundle with its service worker, for pwa.spec only (the dev server never registers a worker).
      command:
        'pnpm exec vite build --mode e2e --outDir dist-e2e && pnpm exec vite preview --mode e2e --outDir dist-e2e --port 5175 --strictPort',
      url: 'http://localhost:5175',
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_TEST_LOGIN: '1' },
    },
    {
      // Edge Functions for the upload flow. An unauthenticated GET answers 403, which counts as "up".
      command: 'pnpm exec supabase functions serve',
      cwd: '../..',
      url: 'http://127.0.0.1:54321/functions/v1/cleanup-reservations',
      reuseExistingServer: true,
      timeout: 90_000,
    },
  ],
  use: { baseURL: 'http://localhost:5174', locale: 'en-US' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /pwa\.spec\.ts/ },
    {
      name: 'pwa',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:5175' },
      testMatch: /(pwa|connectivity|local-cutout)\.spec\.ts/, // the acceptance flows also run with the worker in the fetch path
    },
    // docs/TESTING.md matrix: the shell, accessibility and connectivity specs plus the user flows, on Gecko too.
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
      // Gecko is markedly slower under the parallel load of the full run; assertions get more time than the 5 s default.
      expect: { timeout: 15_000 },
      testMatch:
        /(clothes|editor|drafts|share|connectivity|a11y|admin|delete-account|cutout|cutout-slider)\.spec\.ts/,
    },
    // Safari's canvas cannot encode WebP; the upload pipeline is verified on WebKit too (not a physical iPhone).
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
      testMatch:
        /(upload|clothes|replace|review|editor|export|drafts|publish|discovery|purge|refresh|import|backup|restore|share|share-links|admin|delete-account|connectivity|a11y|cutout|cutout-slider|import-cutout)\.spec\.ts/,
    },
  ],
})
