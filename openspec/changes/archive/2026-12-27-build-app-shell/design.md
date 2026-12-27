## Context

DESIGN_SYSTEM.md fixes tokens, 44 px targets, grid defaults (phone 2 range 2–4, tablet 5 range 3–6, desktop 6 range 4–10) and batch sizes 25/50/100. ADR 0003 splits server state (TanStack Query) from transient state. ADR 0011 keeps default labels as translation keys.

## Goals / Non-Goals

Goals: shell routes, translations, preference persistence, focus-safe dialog, identity-change cache clearing. Non-goals: real garment data (phase 6), PWA install and offline recovery (phase 13), admin screens (phase 12), category management.

## Decisions

- **Routing:** TanStack Router, code-based routes. Dialog state lives in a search parameter (`?item=`) pushed onto history, so Back closes it and the underlying grid stays mounted (scroll and focus preserved). Radix Dialog supplies focus trapping; the opener is re-focused explicitly on close.
- **UI package:** Tailwind v4 with CSS variable tokens for warm-white/ink and dark palettes, Radix Dialog, lucide icons. Components stay small until real reuse appears.
- **i18n:** i18next with per-language JSON. A test enforces identical key sets, non-empty values and placeholder parity. Detection order: stored override, browser languages (en, uk, fr), then `en`. After sign-in the server value wins and is mirrored locally.
- **Identity change:** one `useSession` hook owns the Supabase auth listener. On sign-out or a user change it cancels in-flight queries and clears the Query cache before rendering signed-out UI. Device-level mirrors (language and theme only, no personal data) are kept so the sign-in screen uses the same language; the next user's server settings replace them on load. Supabase session storage is removed by sign-out.
- **Invitation carry-through:** `?invite=` is moved to `sessionStorage` (tab-scoped) before OAuth redirect, sent to `activate` once, then erased even on failure.
- **Test login:** an email/password form exists only when `VITE_TEST_LOGIN=1`; vite config throws if it is set for a production build, so it cannot ship.
- **Fixtures:** a synthetic placeholder grid renders only when `VITE_SHELL_FIXTURES=1` (e2e), so acceptance journeys can run before phase 6. Real data replaces it.
- **Schema fix:** a new migration changes `user_settings` to `columns_phone` 2–4 default 2, `columns_tablet` 3–6 default 5, `columns_desktop` 4–10 default 6, `batch_size` in (25, 50, 100); existing rows are clamped.
- **Visual snapshots:** Playwright screenshot baselines are generated on macOS only and skipped when `CI` is set, until Linux baselines are generated; documented in PROGRESS.

## Risks / Trade-offs

Search-param dialogs mean deep links open modals for IDs that may not exist, so every dialog needs a not-found state. Radix focus restoration can race with route changes, hence the explicit refocus plus a test. Screenshot baselines are platform-specific.
