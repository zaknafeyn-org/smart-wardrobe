import { defineConfig } from 'vitest/config'

// Runs against the LOCAL Supabase stack (see scripts/local-env.mjs). Files run one at a time because they share the
// global capacity row. The setup starts `supabase functions serve` only if it is not already running.
export default defineConfig({
  test: {
    include: ['src/**/*.integration.test.ts'],
    globalSetup: ['./vitest.integration-setup.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
