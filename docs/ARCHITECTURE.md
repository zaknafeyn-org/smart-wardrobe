# Architecture and interfaces

## Workspace

| Path                      | Responsibility                                                                                            |
| ------------------------- | --------------------------------------------------------------------------------------------------------- |
| apps/web                  | React + Vite + strict TS. TanStack Router, Query, Zustand, React Hook Form, Zod, i18next, vite-plugin-pwa |
| packages/domain           | Pure rules, schema versions, validation, quota arithmetic and placement math                              |
| packages/database         | Generated Supabase TS types, typed repositories, API and RPC adapters                                     |
| packages/ui               | Tailwind CSS, shadcn/ui, Radix, Lucide, accessible tokens and controls                                    |
| packages/image-processing | Worker and Canvas API for orientation, alpha, trimming, encoding and hashing                              |
| packages/outfit-editor    | Pure serializer plus Konva/react-konva renderer, gestures and history                                     |
| packages/config           | Shared TS, ESLint and Prettier configuration                                                              |
| supabase                  | Migrations, local config, synthetic seed, pgTAP and Edge Functions                                        |
| e2e                       | Playwright journeys, synthetic fixture generator and screenshots                                          |
| .github/workflows         | PR checks and manual releases                                                                             |

Use pnpm workspaces and Turborepo. In apps/web/src use app, routes, shared, locales/{en,uk,fr} and features/{auth,wardrobe,categories,outfits,composer,sharing,import-export,profile,administration}. Import features via public exports. Domain imports no framework. Components call feature hooks, which call repositories. Query keys include owner, filters and sort. Cancel requests and clear caches on identity changes. Zustand owns transient interaction state. Do not copy entire Query collections into Zustand. Lazy-load composer, fflate/Papa Parse and any experimental models. Use dnd-kit for taxonomy ordering.

## Boundaries

Read owner data and update uncomplicated fields via supabase-js under RLS. Use transactional Postgres functions for invariants. Use Edge Functions for verified binary ingress, invitation redemption, anonymous projections, privileged admin actions and account cleanup. No standalone server. Keep service secrets server-side. Validate DTOs on both sides, return stable error codes and translate in the UI.

| Operation               | Inputs                                                            | Contract                                               |
| ----------------------- | ----------------------------------------------------------------- | ------------------------------------------------------ |
| activate                | verified identity, optional invitation secret                     | Atomic admission and idempotent seed                   |
| save_draft              | outfit ID, expected draft and base versions, placements, metadata | Return revision or conflict with recovery choices      |
| publish                 | draft revision, prepared preview ID, input asset versions         | Verify snapshot, atomically promote and update usage   |
| reserve / finalize      | operation UUID, target, validated sizes, staged keys              | Return existing result on replay, never double charge  |
| deletion_impact / purge | garment, impacted version set, explicit consent                   | Recheck under lock and invalidate dependencies         |
| resolve_share           | token and requested rendition                                     | Project live publication or generic unavailable result |
| update_limits           | target or defaults, limits, expected revision                     | Admin only, auditable, never retroactive for defaults  |

## Editor contract

Persist a versioned domain structure independent of Konva. Wire example for one placement follows.

```json
{
  "schemaVersion": 1,
  "aspectRatio": "4:5",
  "background": null,
  "items": [
    {
      "clothingId": "8ed10905-336f-4d03-876c-af7c987c08e2",
      "centerX": 0.5,
      "centerY": 0.43,
      "width": 0.52,
      "height": 0.4,
      "rotation": 15,
      "flipX": false,
      "zIndex": 0
    }
  ]
}
```

Normalize center and frame dimensions independently by logical canvas width and height. Rotation is clockwise degrees about center. Flip locally, rotate, translate, then apply viewport transform. For an image w×h inside frame W×H use scale min(W/w,H/h) and center the result. Keep the saved frame when an asset changes. Validate finite positive dimensions, distinct IDs, consecutive stacking order and recoverable visible placement. Store no URLs, viewport zoom, selection or history. Convert pointer coordinates through the inverse viewport transform. Commit one history step per gesture. Cancel restores the starting state.

Use downsampled assets while dragging, decode sequentially for full export, release buffers and object URLs. Thirty full 1536² RGBA surfaces alone can approach 270 MiB. Test actual device behavior. Debounce saves after gestures, serialize per draft and keep dirty state until acknowledgement. Retry idempotently. On conflict offer reload or save a separate copy. Never replace a newer draft in the background.

## Live preview strategy

Preview identity includes publication revision, renderer version and ordered garment asset revisions. Render a flattened preview client-side before publishing. Revalidate versions in the publish transaction. On replacement or purge mark affected previews stale in the same commit, enqueue owner-side regeneration and refresh open queries. The owner client processes a bounded queue on change and on next login.

For unattended live links, prototype a bounded server-side fallback using pre-sized private derivatives and the same transform math in a lightweight renderer. Test runtime, memory, alpha and visual parity under actual free limits before relying on it. If that fails, use a browser-prepared staged batch of affected published previews before committing the replacement or purge. Commit only after checking all dependent versions. Preserve the previous state on failure. Never depend solely on the owner returning, send garment files to anonymous clients or silently serve stale output.
