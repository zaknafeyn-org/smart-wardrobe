## Decisions

- **Shell-only worker.** `generateSW` with an empty `runtimeCaching`: only build output is precached. Supabase origins are never cached, so a signed-out or switched user cannot read earlier responses from the worker.
- **Prompt, not auto-update.** A reload under the outfit editor would lose unsaved work. A notice offers "Reload"; the worker waits until asked.
- **No worker in development.** The dev server and the existing browser tests never see it. A separate `e2e` build mode is served with `vite preview` for a dedicated spec. The guard against shipping the test login in a `production` build is untouched.
- **One place for `no-store`.** The Supabase client gets a `fetch` that adds `cache: 'no-store'`, covering REST, storage and functions.
- **Back after sign-out.** Inside the app Back renders the sign-in gate. A page restored from the back-forward cache is reloaded on `pageshow` when no session exists.
- **Recovery.** `PWA_SELF_DESTROY=1` builds a worker that unregisters itself and clears its caches; the steps are in docs/DEPLOY notes in PROGRESS.
