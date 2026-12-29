# Releasing the MVP

**Merging to `main` deploys the web app to production** through Vercel ([ADR 0013](adr/0013-automatic-deployment-on-merge.md)). Merge only with a passing `ci` check, and only code that works with the schema and functions already in production. Supabase's GitHub integration (Deploy to production **on**, branch `main`, directory `.`) also applies new migrations and deploys the declared Edge Functions on merge. **Back up the database by hand before merging a migration**; nothing else does.

The `release` workflow, for database migrations, functions and the release record, is started by hand, proves the chosen commit, writes a record, and waits for explicit approval before its production changes. It cannot run until the one-time setup below is done. Never put production credentials in local or preview builds.

## Before the first release (one time)

1. Create the hosted Supabase project and the Vercel project yourself. Review [Supabase pricing](https://supabase.com/pricing) and [Vercel Hobby terms](https://vercel.com/docs/plans/hobby); the planning baseline is 1 GB file storage, 500 MB database and 5 GB egress. Keep the deployment personal and noncommercial.
2. Supabase production settings (hosted dashboard or `supabase config push` after review):
   - Auth: Google provider only; `site_url` is the production origin; `additional_redirect_urls` lists exact production callback origins and nothing else (no wildcards, no preview origins).
   - Before-user-created hook enabled (`public.hook_before_user_created`), email sign-up disabled, JWT expiry and refresh as in `supabase/config.jsonc`.
   - Storage: the private `wardrobe` bucket exists (created by migrations); no public bucket.
   - Edge functions `upload-image`, `resolve-share`, `delete-account` and `cleanup-reservations` published; schedule `cleanup-reservations` (and any scheduled cleanup) in the project.
   - Create the first administrator by adding your email to the allowlist with the admin role through the database console, then sign in.
3. Vercel project settings:
   - Production environment: `VITE_SUPABASE_URL` (https, production), `VITE_SUPABASE_PUBLISHABLE_KEY`, `PRODUCTION_SUPABASE_REF`.
   - Preview environment: an isolated test project's URL and key, never the production reference. `PRODUCTION_SUPABASE_REF` is set in every environment so a preview that resolves to production fails its build.
   - Git deployment of `main` stays enabled. Builds of `factory/**` branches are disabled in `vercel.json`.
4. GitHub: create the `production` environment with required reviewers; add the secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `PRODUCTION_SUPABASE_REF`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` to that environment only.
5. A person signs in with Google once on the production origin, and the Google OAuth client lists the production callback.

## Rehearse locally (anytime, local Docker only)

```
pnpm exec supabase start
node scripts/release/upgrade-rehearsal.mjs --from=<previous release's last migration>
node scripts/release/restore-rehearsal.mjs
node scripts/local-env.mjs pnpm build && pnpm release:bundle
pnpm release:test
```

- Upgrade: resets to the previous release schema, adds data, applies the later migrations, then requires identical rows and a schema equal to a fresh install.
- Restore: backs up rows (public and auth) and a stored object, wipes the stack, restores, and compares by digest.
- Bundle: scans the build for credentials and checks the gzip budgets (entry 320 KB, scripts 560 KB, styles 20 KB). Build with a backend address, as above: without one the Supabase client is dropped from the build, and the check fails.

## Release

1. Merge to `main` and wait for CI. Pick the commit (full 40 character SHA) and note the previous release (SHA or tag).
2. Take a backup yourself and write down its reference:
   - Database: `supabase db dump` of the hosted project (or a dashboard backup) for roles, schema and data.
   - Objects: download the `wardrobe` bucket (storage API or S3-compatible access) to storage you control. The hosted free plan does not give point-in-time recovery, so this is the recovery path.
   - Rehearse the restore of that backup into the local stack when the change touches data (`scripts/release/restore-rehearsal.mjs` shows the procedure).
3. Check free capacity (database size, storage and egress) against the plan limits.
4. Run the workflow: Actions → release → Run workflow with the SHA, the previous release and the backup reference. The `verify` job runs every check and rehearsal and uploads `release-record.json` (commit, migration state, results, backup reference, changelog, rollback steps).
5. If anything failed, nothing is promoted. Fix and start again with a new commit.
6. Approve the `production` environment. The `promote` job applies migrations (`supabase db push`), publishes the functions, then deploys the web build with `vercel deploy --prod` and keeps the deployment address. The CLI's `db push` targets the local database unless `--remote` is given; the workflow always passes it, after a dry run that lists the pending migrations. The build itself fails if the environment is wrong.
7. Verify on the production origin: sign in with Google; deep links reload (rewrite to `index.html`); the OAuth return path lands in the app; add an item; publish an outfit; create a public link, open it signed out, revoke it and confirm it is gone; install the PWA and, on the next release, confirm the update prompt appears.
8. Keep the release record with the backup reference.

## Rollback

Migrations are forward-only; never edit an applied migration.

1. Stop risky writes: pause sign-ups or promote nothing further while you work.
2. Web: the `promote` job uploads `deployment.txt` (the deployment address) as the artifact `deployment-<sha>`. Take the address from the previous release's artifact and run `vercel rollback <that address>` (or promote it from the Vercel dashboard). The service worker updates on the next visit; use `PWA_SELF_DESTROY=1` for a recovery build only if a bad worker is cached.
3. Functions: redeploy them from the previous release commit.
4. Database: write a corrective migration and release it. Restore from the backup reference only for damaged data and only after explicit approval; restoring is destructive.
5. Verify as in step 7.

## When the hosted project is unavailable

Free Supabase projects can pause after a week of inactivity. Resume it from the dashboard (data is kept) and wait for the services to answer. While it is down, the app shell still loads from the installed PWA, but private data does not; the app shows its offline notice for lost connectivity and request errors on screens. A dedicated "service paused" message is not built yet (see PROGRESS).

## Not covered here

Real devices (install, update prompt, sharing, OAuth on phones), VoiceOver and TalkBack, the first real deployment, and the hosted backup/restore path have not been exercised; see PROGRESS.
