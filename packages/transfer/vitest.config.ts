import { defineConfig } from 'vitest/config'

// The pure core (limits, parsing, matching, plan) is held to docs/TESTING.md's 90% branch coverage. worker.ts and client.ts
// need a browser Worker and are covered by the Playwright import tests.
export default defineConfig({
  test: {
    coverage: {
      include: ['src/**'],
      exclude: ['src/**/*.test.ts', 'src/index.ts', 'src/worker.ts', 'src/client.ts'],
      thresholds: { branches: 90, lines: 90, functions: 90, statements: 90 },
    },
  },
})
