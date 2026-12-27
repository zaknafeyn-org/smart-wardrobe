# Installing and testing on a real phone

This is the hand-off for everything the automated suite cannot prove: installing the app on an iPhone, using it there, and configuring a hosted copy. Nothing in sections 1 and 2 was run by the author (there was no phone or host in the build environment); the steps come from the code and config in this repository, so treat a step that does not work as a finding and write it down in `docs/PROGRESS.md`.

An installed web app on iOS needs **HTTPS** (service workers and "install" only work in a secure context). `http://192.168.x.x` over Wi-Fi loads the app but cannot register the worker, so it cannot test the install flow. Pick one route.

## 1. Route A: try it before deploying (local stack through two HTTPS tunnels)

Use only synthetic accounts and generated images. A tunnel sends traffic through a third party, so never put real photos or a real account on it.

What you need: Docker running, the repository set up as in the README, and a free HTTPS tunnel tool such as `cloudflared` (quick tunnels need no account). The phone must reach two things: the web app and the Supabase API, because the app talks to the API directly.

1. Start the backend and functions (README sections 2 and 3): `pnpm exec supabase start`, `pnpm exec supabase db reset`, and in a second terminal `pnpm exec supabase functions serve`.
2. Tunnel the API: `cloudflared tunnel --url http://127.0.0.1:54321`. Note the printed `https://….trycloudflare.com` address (call it `API_URL`).
3. Build the app against that address, in the `e2e` mode (the `production` mode refuses the password test login on purpose):
   ```sh
   cd apps/web
   VITE_SUPABASE_URL=<API_URL> VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key from `pnpm exec supabase status`> VITE_TEST_LOGIN=1 pnpm exec vite build --mode e2e --outDir dist-phone
   ```
4. Serve it: `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.trycloudflare.com pnpm exec vite preview --mode e2e --outDir dist-phone --port 5175` (the variable lets Vite accept the tunnel's host name; if the page answers "Blocked request", this is the cause).
5. Tunnel the app: `cloudflared tunnel --url http://127.0.0.1:5175`, and open that `https://….trycloudflare.com` address on the iPhone.
6. Create a synthetic member (README, "Run the app") against the **local** API from your computer, then sign in on the phone with the test email and password.
7. Stop the tunnels, `vite preview` and `supabase stop` when you finish, and delete `dist-phone`.

Limits of this route: the quick-tunnel address changes every run, so an installed icon stops working after the tunnel restarts (delete it and install again); Google sign-in and the hosted headers from `vercel.json` are not exercised. It does exercise the manifest, icons, safe-area spacing, the service worker, offline behaviour, and every wardrobe feature.

## 2. Route B: a real hosted copy (needed for Google sign-in and headers)

You do this yourself; the project never deploys on its own. Free tiers are enough. Order matters.

1. **Supabase project** (hosted). Link the CLI (`pnpm exec supabase link --project-ref <ref>`) and apply the schema with `pnpm exec supabase db push`. Do not run `db reset` against it.
2. **Auth.** Enable only the **Google** provider (create a Google OAuth client; its authorised redirect URI is the one Supabase shows for the provider). Register the `before_user_created` hook `public.hook_before_user_created` in the Auth hook settings (this is what keeps non-allowlisted people out). Set the **Site URL** to your app address and add that address, and `<address>/profile/delete` (re-authentication returns there), to the redirect allow-list.
3. **First admin.** In the SQL editor, as owner, once: `insert into public.allowlist (email_normalized, initial_role) values ('<your google email, lowercase>', 'admin');` (see `docs/SECURITY.md`). Signing in then activates you as admin. Everyone else is added from Profile > Administration or the invitation flow.
4. **Edge functions.** `pnpm exec supabase functions deploy` for `upload-image`, `resolve-share`, `delete-account` and `cleanup-reservations` (all four are configured with `verify_jwt: false` in `supabase/config.jsonc`; the functions check the caller themselves). The service key is provided to hosted functions by Supabase; never put it in the app.
5. **Schedule the cleanup.** `cleanup-reservations` (frees abandoned uploads and finishes interrupted account deletions) must be called on a schedule with the service key, for example every 10 minutes. Nothing schedules it yet; until you do, deletions that were interrupted stay pending.
6. **Vercel.** Import the repository. `vercel.json` already sets the install, build and output settings and the cache and security headers. Add only two environment variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (the publishable key, never the service key). Never set `VITE_TEST_LOGIN`; the production build refuses it.
7. **Check headers** after the first deploy (`curl -sI https://<address>/ | grep -i cache-control` should say `no-cache`; the same for `/sw.js`; `/assets/<file>` should say `immutable`).

## 3. Installing on the iPhone

Use **Safari** (Chrome on iOS can add to the Home Screen too, but Safari is the reference).

1. Open the address, sign in, and let it finish loading once (this lets the service worker install).
2. Tap Share, then **Add to Home Screen**, then Add. The icon is a white hanger on dark ink; the name is "Wardrobe".
3. Open it from the Home Screen icon. It should open full screen with no Safari address bar.
4. To remove it: touch and hold the icon, Remove App. Do this between runs of "fresh install".

## 4. What to test on the phone, and what a pass looks like

Write each result (pass, fail, notes, iOS version, device) into `docs/PROGRESS.md`.

**Install and shell**

- Opens full screen; the status bar and the bottom tab bar are not clipped by the notch or home indicator (safe-area spacing). Rotate once.
- Launch online opens the app straight to Clothes (or the sign-in screen when signed out).
- The tab bar labels fit and every tab is reachable with a thumb.
- Switch to another app for a minute and return: still signed in, no blank screen.

**Offline and recovery** (Airplane mode)

- Reload while offline: the app shell opens, shows the "You are offline" notice, and no garment or account text appears.
- In the outfit editor, change the name, go offline, keep editing: the unsaved status shows, the text stays. Go online: it saves by itself, and Drafts shows exactly one outfit, not two.
- Interrupt an upload (turn on Airplane mode during it): it fails with a clear message and can be retried without duplicates.

**Privacy and sign-out**

- Sign out, then use the system swipe-back and Back gestures several times: only the sign-in screen appears, never garments or outfits. Repeat after killing and reopening the app.
- Sign in as a second member on the same phone: nothing from the first member is visible (filters, selection, images).
- Open a public share link (from Share) in a private tab while signed out: it works and shows only that outfit.

**Updates** (hosted only)

- Deploy a small change. Reopen the installed app: after a moment a "new version is ready" notice appears with Reload. While you are in the editor with unsaved text, the page must not reload by itself.
- If an installed app ever shows a stale or broken version, use the recovery in section 6.

**Carry-overs from earlier phases (never run on a phone)**

- Drag, rotate and scale layers in the editor; 30 layers; export an outfit and open it in Photos.
- Photo upload from the library and the camera; many photos at once; replace an image; memory behaviour on an older phone.
- Import a ZIP, make a full backup, restore it (a large wardrobe is the real test; note time and whether Safari reloads the page).
- Copy and native share of a share link; revoke it and confirm the link stops working.
- Delete account: the Google re-authentication prompt, the goodbye page, and that signing in again is refused until an admin re-adds you (hosted only).
- Admin screens on a phone: members, limits, capacity bar.
- Two devices: start a draft on one and open it on the other; publish and view.

**Accessibility**

- VoiceOver (Settings > Accessibility): sign-in, Clothes cards (each reads name and category), the item dialog (focus stays inside, closes with the Escape/Done action), the editor layer list, the tab bar.
- Text size at the largest setting and Bold Text: nothing overlaps or is cut off.
- Low-memory behaviour: with many apps open, run the editor with 30 layers and an import; note any reload or crash.

## 5. Browsers and Android (when you have them)

Repeat sections 3 and 4 on Android Chrome (the install is the browser's Install app prompt or menu entry, not Share). Desktop browsers are covered by the automated matrix (Chromium, WebKit, Firefox).

## 6. If something goes wrong

- **A bad service worker is stuck on phones.** Build and deploy with `PWA_SELF_DESTROY=1`; the next `sw.js` unregisters itself and clears its caches. Then deploy normally again. The page and `sw.js` are served `no-cache`, so phones pick the replacement on their next load.
- **Stale or private data after sign-out.** Report it as a bug with the steps; the design says no private response is cached by the worker or the browser.
- **"Blocked request" through a tunnel.** See Route A step 4.
- **Sign-in loops or "not allowed".** Check the Auth redirect allow-list (section 2, step 2) and that the email is on the allowlist.
