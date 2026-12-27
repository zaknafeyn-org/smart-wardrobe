import { defineConfig } from 'vitest/config'

// docs/TESTING.md: 90% branch coverage on transform rules. decode.ts, worker.ts and client.ts need a browser
// (createImageBitmap, OffscreenCanvas, Worker) and are covered by the Playwright upload tests instead.
export default defineConfig({
  test: {
    setupFiles: ['./src/test-setup.ts'],
    coverage: {
      include: ['src/**'],
      exclude: [
        'src/**/*.test.ts',
        'src/index.ts',
        'src/test-setup.ts',
        'src/decode.ts',
        'src/worker.ts',
        'src/client.ts',
      ],
      thresholds: { branches: 90, lines: 90, functions: 90, statements: 90 },
    },
  },
})
