## Why

The shell spec calls for an installable app that needs a connection for private data, and `main` is now built for Vercel. There is no manifest, icon, service worker or cache policy, so the app cannot be installed, the iOS safe-area padding is inert, and private responses may linger in the browser HTTP cache after sign-out.

## What Changes

- Install metadata: web manifest (standalone, start at Clothes), generated icons (any, maskable, apple-touch), theme colours, `viewport-fit=cover`.
- A service worker that precaches the app shell only. It stores no API, storage or function response. Updates are offered, never applied under an editor.
- An offline notice and a "new version" notice; online-only failure recovery already exists for saves and is covered by an e2e through a real offline switch.
- All private requests carry `cache: no-store`; deployment headers keep the document and the worker fresh and the hashed assets immutable.
- Sign-out hygiene for a page restored from the back-forward cache.
- A documented way out of a faulty worker (self-destroying build).

## Impact

Baseline requirements referenced: Connectivity, Identity change hygiene (shell). New dev dependencies `vite-plugin-pwa`, `workbox-build`, `workbox-window` (named in ARCHITECTURE) with the lockfile.
