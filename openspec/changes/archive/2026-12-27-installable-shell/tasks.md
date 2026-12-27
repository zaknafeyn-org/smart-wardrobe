## 1. Install

- [x] 1.1 Manifest, generated icons, meta tags, safe-area viewport
- [x] 1.2 Service worker (shell only, prompt updates, self-destroy switch), update notice
- [x] 1.3 Deployment headers

## 2. Privacy and connectivity

- [x] 2.1 `no-store` on every Supabase request; verify storage headers
- [x] 2.2 Offline notice
- [x] 2.3 Back-forward cache reload after sign-out

## 3. Verify

- [x] 3.1 pwa.spec on a built bundle: worker, precache contents, offline shell, installability
- [x] 3.2 e2e: sign-out and Back; interrupted save, reconnect, one draft
- [x] 3.3 Full pipeline, PROGRESS, archive
