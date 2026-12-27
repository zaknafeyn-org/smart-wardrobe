import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  // The password test login and sample fixtures must never reach a production bundle.
  if (mode === 'production' && (process.env.VITE_TEST_LOGIN || process.env.VITE_SHELL_FIXTURES)) {
    throw new Error('VITE_TEST_LOGIN and VITE_SHELL_FIXTURES are development/test only')
  }
  return {
    plugins: [tailwind(), react()],
    server: { port: 5173 },
    // The WebP codec locates its .wasm next to itself via import.meta.url, so it must not be pre-bundled.
    optimizeDeps: { exclude: ['@jsquash/webp'] },
    worker: { format: 'es' as const },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['./src/test-setup.ts'],
      coverage: {
        include: ['src/**'],
        exclude: ['src/main.tsx', 'src/test-setup.ts', 'src/**/*.test.*', 'src/**/*.d.ts'],
      },
    },
  }
})
