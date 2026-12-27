## Why

Phase 3 turns the backend gate into a usable, translated, accessible shell so later feature phases only add screens.

## What Changes

- Responsive routes with four labeled bottom tabs (Clothes, Outfits, Collections, Profile); Collections is an empty screen.
- Theme tokens (light, dark, system), English/Ukrainian/French translations, language detection with persisted override.
- Sign-in with Google, invitation-token carry-through, activation, pending/denied states and sign-out that clears every cached private value.
- Profile screen persisting names and display preferences to `user_settings`.
- Accessible read-only dialog driven by browser history: Back closes it, restores focus and preserves the grid.
- `packages/ui` with tokens and shared primitives.
- Migration aligning `user_settings` ranges and defaults with docs/DESIGN_SYSTEM.md (phase 2 used placeholder ranges).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shell` — adds localization and accessible-dialog requirements. Existing Navigation, Preferences and Connectivity requirements are implemented here, not altered.

## Impact

New web routes, `packages/ui`, locale files, one migration, regenerated types, e2e and screenshot fixtures. No Google client secret, hosted settings or deployment. A development-only password login exists for local e2e and is rejected from production builds.
