import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  // The password test login and sample fixtures must never reach a production bundle.
  if (mode === 'production' && process.env.VITE_TEST_LOGIN) {
    throw new Error('VITE_TEST_LOGIN is development/test only')
  }
  return {
    plugins: [
      tailwind(),
      react(),
      VitePWA({
        // The page decides when to reload: an update under the editor would throw away unsaved work.
        registerType: 'prompt',
        injectRegister: false,
        // Emergency exit: PWA_SELF_DESTROY=1 builds a worker that unregisters itself and clears its caches.
        selfDestroying: process.env.PWA_SELF_DESTROY === '1',
        manifest: {
          id: '/',
          name: 'Smart Wardrobe',
          short_name: 'Wardrobe',
          description: 'A private online wardrobe.',
          start_url: '/clothes',
          scope: '/',
          display: 'standalone',
          background_color: '#faf9f6',
          theme_color: '#faf9f6',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // The shell only: build output. Nothing from the data, storage or function services is ever stored.
          globPatterns: ['**/*.{js,css,html,wasm,png,webmanifest}'],
          maximumFileSizeToCacheInBytes: 3_000_000,
          runtimeCaching: [],
          navigateFallback: '/index.html',
          cleanupOutdatedCaches: true,
        },
        devOptions: { enabled: false },
      }),
    ],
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
