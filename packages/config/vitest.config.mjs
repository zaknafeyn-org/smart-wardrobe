import { defineConfig } from 'vitest/config'

// The boundary tests run the whole linter in-process; a shared CI runner needs more than the 5 s default.
export default defineConfig({ test: { testTimeout: 60_000 } })
