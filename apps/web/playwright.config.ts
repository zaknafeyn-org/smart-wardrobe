import { defineConfig } from '@playwright/test'

// Requires the LOCAL Supabase stack; run through scripts/local-env.mjs (pnpm test:e2e).
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002 } },
  // Screenshot baselines are macOS-rendered; CI (Linux) skips them until Linux baselines exist.
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
  webServer: {
    command: 'pnpm exec vite --port 5174 --strictPort',
    url: 'http://localhost:5174',
    reuseExistingServer: false,
    env: { VITE_TEST_LOGIN: '1', VITE_SHELL_FIXTURES: '1' },
  },
  use: { baseURL: 'http://localhost:5174', locale: 'en-US' },
})
