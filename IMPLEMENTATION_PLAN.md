# Smart Wardrobe implementation plan

**Approved scope · 27 December 2026 · Planning baseline, no implementation claimed**

Build a private online wardrobe for a couple and invited family or friends. The first demonstration is a complete journey. Sign in with Google, add three transparent garments, compose and publish a look, reopen it on a second device and confirm that it remains editable. Complete this by phase 8. The MVP ends at phase 14. Phase 15 is optional.

## Start here

Use the repository package when available. Read AGENTS.md, PRODUCT_SPEC.md, docs/ARCHITECTURE.md and the relevant OpenSpec capability before editing. Begin with the existing validate-mobile-editor change. In an existing repository, inspect and merge files selectively. Preserve unrelated work. If using this document alone, create the supporting files and change records from these requirements as you go.

## Decisions that shape the build

- Use pnpm workspaces, Turborepo, React, Vite, strict TypeScript and Supabase. Deploy the static PWA on Vercel. Use free plans only. Keep the Supabase backend in the same repository.
- Keep owner data private. Google authentication identifies the person. Membership grants access. Admins manage accounts and capacity without wardrobe read privileges.
- Store one optimized WebP and thumbnail per item. Store editable normalized placements referencing live items. Render separate, replaceable outfit previews. Never publish source garments.
- Preserve the last publication during autosave. A sharing link follows published changes and its own field selection. Revoke on deletion. Clothing replacements affect published outfits immediately.
- Target 100–150 garments per person. Default to 200 garments and 50 MiB including thumbnails, whichever binds first. A quota is a ceiling, not reserved capacity. Count previews, staging and pending deletion against global limits.
- Ship English, Ukrainian and French. Support mobile touch, desktop controls and PWA installation. Keep Collections empty. Defer AI recommendations, offline editing and commercial features.

## Execution

Dependencies refer to phase numbers. Split each phase into reviewable vertical changes. Run the smallest relevant tests during development and all required checks before closing a phase. Track proof in the change tasks and progress log.

### 0. Prototype mobile editing

**Depends on** —

- [ ] Create a disposable Vite harness with transparent fixture layers and a pure transform serializer. Use the same coordinates on touch and desktop.
- [ ] Profile 30 layers, a 2048 px export and pointer cancellation on iOS and Android. Document peak memory, frame times and fallback.
- [ ] **Acceptance** — Reload at a different viewport with ≤1 CSS px center drift and no lost rotations. Record real-device checks still pending.

### 1. Bootstrap the workspace

**Depends on** 0

- [ ] Pin toolchain and create packages, app shell, local Supabase config, seed and CI scripts. Move only proven prototype code.
- [ ] Reset twice from migrations, generate types and enforce import boundaries. Enable strict OpenSpec validation.
- [ ] **Acceptance** — A clean clone installs from lockfile, builds and runs a seeded smoke test without production secrets.

### 2. Restrict membership

**Depends on** 1

- [ ] Create profile, settings, roles and membership policies. Seed the operator allowlist before Google OAuth.
- [ ] Implement invitation redemption, onboarding transaction and session teardown. Add an isolated local test identity fixture.
- [ ] **Acceptance** — Two concurrent redemptions activate exactly one membership. An unlisted Google identity cannot read, upload or self-promote.

### 3. Build the app shell

**Depends on** 2

- [ ] Create responsive routes, theme tokens, translated navigation, empty Collections screen and read-only dialogs.
- [ ] Wire preference persistence and accessible focus handling. Add screenshot fixtures for all three languages.
- [ ] **Acceptance** — At 320 px French labels fit. Browser Back closes the modal, restores focus and preserves the grid.

### 4. Organize a wardrobe

**Depends on** 3

- [ ] Seed stable per-owner categories and children once. Build reorder, reassignment, dictionary management and profile forms.
- [ ] Add constraints for sibling names and owner-bound references. Include archived rows in moves.
- [ ] **Acceptance** — Deleting a populated category without a destination fails. Moving it updates active and archived items together.

### 5. Process private images

**Depends on** 2, 4

- [ ] Implement the image worker, thumbnails, upload reservations, server validation, accounting and cleanup. Deliver a single-item upload path first.
- [ ] Simulate upload retries, stale reservations and partial object writes. Test source disposal and opaque warnings.
- [ ] **Acceptance** — Two uploads race for one slot. Only one commits and cleanup eventually returns unused bytes.

### 6. Browse and edit clothes

**Depends on** 4, 5

- [ ] Deliver read-only detail, explicit edit, image replacement, multi-select, filters and stable cursor paging.
- [ ] Implement multi-file review, tag suggestions, favorites and bulk metadata operations. Test requests under rapidly changing filters.
- [ ] **Acceptance** — From 150 items, filter, load more, inspect and return with the same selection and scroll. Replacing an image preserves the item ID.

### 7. Compose an outfit

**Depends on** 0, 6

- [ ] Connect the layer editor to the active-item picker. Add guides, history, gesture arbitration and accessible controls.
- [ ] Add backgrounds, aspect ratios, layer ordering, export and native share fallback. Exercise duplicate selection on touch.
- [ ] **Acceptance** — Compose with three garments, undo a rotation, resize the viewport and export a clean image without guides.

### 8. Save and publish

**Depends on** 7

- [ ] Add drafts, revision checking, atomic publication, preview generation, outfit grid, duplication and usage links.
- [ ] Prove the first complete cross-device journey before expanding scope. Cover stale saves and deleted drafts.
- [ ] **Acceptance** — Publish on a phone, reopen on desktop, change a draft and confirm the published view is unchanged until republished.

### 9. Handle removal and replacement

**Depends on** 8

- [ ] Build archive, restore, impact preview, confirmed permanent deletion and reference cleanup for both draft and published data.
- [ ] Invalidate every affected preview on image changes. Implement retryable regeneration and storage cleanup.
- [ ] **Acceptance** — Archive a dress used twice, then purge it. Exactly the confirmed empty outfit disappears and the other keeps its remaining layers.

### 10. Import and back up

**Depends on** 6, 9

- [ ] Parse ZIP and CSV in a worker. Show a dry run, category approvals, quota estimates and row-level outcomes.
- [ ] Implement all three exports and resumable v1 restore with owner-local ID maps. Test using the included manifest.
- [ ] **Acceptance** — Round-trip to a second account with editable placements, archived references and no copied permissions or public links.

### 11. Share live outfits

**Depends on** 8, 9

- [ ] Implement field picker, expiry, link management and a public read endpoint serving flattened imagery only.
- [ ] Connect revision invalidation, no-store responses, usage controls and link revocation to the public route.
- [ ] **Acceptance** — Two links reveal different fields. Draft changes stay private. Replacement updates the public render and revocation blocks the next fetch.

### 12. Operate private accounts

**Depends on** 2, 5, 11

- [ ] Build Profile admin screens for admission, limits, usage, suspension, role changes and audit history.
- [ ] Implement self-deletion and idempotent cleanup. Exercise global capacity alerts and default changes.
- [ ] **Acceptance** — An admin can change a quota without seeing another wardrobe. A suspended session loses access on its next request.

### 13. Install and polish

**Depends on** 3, 8, 10, 11, 12

- [ ] Add install metadata, icons, app-shell versioning and online-only failure recovery. Complete keyboard and screen-reader passes.
- [ ] Run the browser matrix and test low-memory phones. Eliminate private response caching and stale account data.
- [ ] **Acceptance** — Install, sign in, interrupt a save, reconnect and retry without duplication. Sign out and confirm Back reveals no private content.

### 14. Release the MVP

**Depends on** 13

- [ ] Run security, migration, performance and restore rehearsals. Prepare production settings and manually triggered release workflow.
- [ ] Record build SHA, migration state, test results, backup reference and rollback steps. Keep database and function releases operator-controlled (web deployment: ADR 0013).
- [ ] **Acceptance** — Fresh-install and upgrade rehearsals pass. Operator can reproduce a release and rollback without production data in previews.

### 15. Experiment with local cutouts

**Depends on** 14

- [ ] Behind a disabled flag, evaluate a local model for license, download size, device memory and edge quality.
- [ ] Offer preview, cancel and original-input fallback. Keep all inference on-device and isolate the bundle.
- [ ] **Acceptance** — With flag off no model downloads. With flag on network inspection shows no image transfer to an inference service.

## Completion rules

Each change must include positive and failure tests, translations for new UI, migration and access policies where applicable, a verified recovery path and an OpenSpec update for behavioral changes. Record the commands, outcomes and remaining uncertainties. Never count a simulated device test as physical-device evidence.

Use conventional commits. Run strict spec validation, formatting, lint, type checks, tests, migration reset, RLS tests, build and critical browser journeys in CI. Keep production credentials outside local and preview builds. Merging to `main` deploys the web app (ADR 0013), so merge only checked changes on a maintainer's decision. Stop for unresolved product decisions, significant architectural departures or destructive actions. Continue independent work when one check requires external access.

## Proposed defaults for unspecified details

Treat these as reversible implementation choices. Start at 25 items per batch, image-only cards, portrait 4:5 and a white background. Use the newest update to break ties before the stable ID where relevant. Count draft-only outfits once toward the outfit limit. Count usage by distinct published outfit. Let an unnamed nonempty draft autosave but require a name for publication. Include draft dependencies in deletion warnings. Restore backups by adding records with new IDs. Block stale public renders while regenerating. Revisit these choices if user tests expose friction.
