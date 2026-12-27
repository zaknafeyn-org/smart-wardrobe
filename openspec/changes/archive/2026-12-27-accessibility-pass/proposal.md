## Why

Phase 13 asks for keyboard and screen-reader passes and a browser matrix. Nothing automated checked accessibility, and Firefox was not covered.

## What Changes

- Automated WCAG 2.1 A/AA scans (axe) of every main screen in light and dark, plus the item dialog and the editor; serious and critical findings fixed.
- Accessible names now contain the full visible text of cards and layer rows (WCAG 2.5.3 label in name).
- Keyboard-only checks for the tab bar, the item dialog (focus kept inside, returned on close) and the editor.
- A Firefox project for the user-flow, accessibility and connectivity specs.

## Impact

Baseline requirements referenced: Accessible dialogs, Navigation (shell). No behaviour change beyond names. A real screen-reader pass and low-memory phones stay as physical checks.
