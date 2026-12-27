## Decisions

- **axe in Playwright** (`@axe-core/playwright`, free) asserting zero serious or critical findings; minor and moderate findings are not gating.
- **Label in name.** Button names are built from the same strings the card shows (name, category; layer name, rotation), separated by real spaces.
- **Safari keyboard.** Safari does not Tab to buttons by default, so keyboard-only specs skip WebKit and the check is recorded as a physical one.
- **Firefox** runs a subset (not upload, whose WebP encoding path is covered on Chromium and WebKit).
