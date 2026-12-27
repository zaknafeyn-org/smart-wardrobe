import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: { environment: 'jsdom', coverage: { include: ['src/theme.ts'], thresholds: { branches: 90 } } },
})
