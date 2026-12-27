import { defineConfig } from 'vitest/config'

// docs/TESTING.md: 90% branch coverage on transform and lifecycle rules.
export default defineConfig({
  test: {
    coverage: {
      include: ['src/**'],
      exclude: ['src/**/*.test.ts', 'src/index.ts'],
      thresholds: { branches: 90, lines: 90, functions: 90, statements: 90 },
    },
  },
})
