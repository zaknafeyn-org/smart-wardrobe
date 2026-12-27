# Interface and interaction

Aim for a quiet fashion catalog. Use generous negative space, neutral backgrounds, subtle separators and consistent garment scale. Keep photos uncropped with contain-fit. Start with warm white #FAF9F6, ink #20201E and muted #63635F. Dark mode uses #181817 with #F5F4F0 text. Verify contrast in context. Use a system sans for UI and restrained serif display headings. Use 4 px spacing increments, 12 px card radii and 44 px minimum touch targets. Respect reduced motion, browser zoom and safe areas.

| Width             | Grid default | Range | Composer                            |
| ----------------- | -----------: | ----- | ----------------------------------- |
| Under 768 px      |            2 | 2–4   | Canvas above collapsible picker     |
| 768–1023 px       |            5 | 3–6   | Adaptive drawer or side panel       |
| 1024 px and above |            6 | 4–10  | Canvas with side picker and toolbar |

Clothes and Outfits share image-only, image + name, or image + name + category modes. For outfits use distinct component categories in the third mode. Support borders on/off and Load more batches of 25, 50 or 100. Show placeholders with stable aspect ratios. Keep the four labeled bottom tabs and persistent add action clear of the last row.

Clothes opens with search, horizontally scrollable parent tabs, optional child row, active filter chips, Reset, sort and multi-select. Tap opens a large read-only modal with all metadata, usage strip and explicit Edit. Bulk selection shows count, scope and actions. Confirm permanent removal in a distinct step. Outfits has a separate Drafts entry. In the editor keep Undo, Redo, save status, Publish and a way to leave reachable on small screens. Separate canvas color from theme.

Profile groups identity, display, language, category and location management, archive, usage, backup, sign-out and deletion. Show administration only for authorized accounts. Every data surface needs loading, empty, zero matches, offline, failure/retry and permission-denied states. Announce saves and errors, trap and restore focus, provide keyboard movement/resize/layer controls, and pair each warning color with text.

Detect en, uk or fr on first visit, otherwise en. Persist overrides. Keep default labels as translation keys, preserve custom labels across locales. Use localized plural forms and dates. Never translate user data or machine-format CSV headers.
