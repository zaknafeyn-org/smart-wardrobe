import { defineConfig, devices } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  reporter: [['list'], ['json', { outputFile: 'test-results/report.json' }]],
  webServer: { command: 'npx vite --port 5199', url: 'http://localhost:5199', reuseExistingServer: true },
  use: { baseURL: 'http://localhost:5199' },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'chromium-android-emulated', use: { ...devices['Pixel 7'] } },
    { name: 'webkit-iphone-emulated', use: { ...devices['iPhone 14'] } },
  ],
})
