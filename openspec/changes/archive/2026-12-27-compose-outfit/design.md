## Decisions

- **Renderer in the app.** ADR 0007 fixes Konva; ADR 0002 says to avoid packages without a real boundary, so the React and Konva code lives in `apps/web/src/features/outfits`. All pure math stays in `packages/outfit-editor` and `packages/domain` where the 90% branch gate applies.
- **Asset size from the decoded bitmap.** Items carry no width or height. The editor decodes each garment's main image once, records its natural size and draws a 512 px preview (what the iPhone benchmark validated). Export decodes the same objects at full size. No migration.
- **Gesture arbitration is pure.** The first finger decides whether a gesture belongs to a layer or to the view (`modeOnDown`); later fingers join it. Cancel restores the starting state and records no history step.
- **History.** One entry per gesture; each discrete control action (add, remove, flip, rotate step, resize step, reorder) is one entry; no-ops (same object) record nothing.
- **Guides** snap during one-finger drags only (not pinch) within 6 screen px, to frame center and edges and to the centers and edges of other layers.
- **Test hook.** Parity tests need renderer truth, so a `window` hook exists only under `import.meta.env.DEV`; the production bundle is checked for it.
- **Picker data** reuses the paged `list_items` query (active items, search), so no new backend work and no direct Supabase calls from components.

## Risks / Trade-offs

Real-finger gestures were not validated beyond the Phase 0 iPhone run; multi-touch is exercised with synthetic pointer events. Leaving the page loses the composition (Phase 8 adds drafts).
