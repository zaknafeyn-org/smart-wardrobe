## 1. Filter swatches

- [ ] 1.1 Configure the common-color `CheckGroup` in `FilterSheet.tsx` to use the existing palette swatches, swatch-only labels, and round Multicolor styling. Leave custom colors and filter state wiring untouched.

## 2. Acceptance tests

- [ ] 2.1 In `apps/web/e2e/clothes.spec.ts`, verify the filter sheet exposes Blue and Multicolor as named checkboxes, with visually hidden names and matching hover titles. Check that the swatches follow their checkboxes and that Blue is a solid square and Multicolor a round gradient. Verify native tooltip display by hovering on a desktop browser; automated coverage can assert the title text.
- [ ] 2.2 Seed items with distinct palette values. Select Blue and verify only matching items appear; add Multicolor and verify items of either selected color appear. Combine with a season to verify both filter groups are required, then clear the filters and verify the full set returns.
- [ ] 2.3 Run the wardrobe Playwright tests, including existing item edit swatch coverage, and validate the OpenSpec change.
