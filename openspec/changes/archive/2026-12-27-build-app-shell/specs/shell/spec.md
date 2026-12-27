## ADDED Requirements

### Requirement: Localization

The app SHALL ship English, Ukrainian and French, detect the first-visit language from the browser with English as fallback, and persist an explicit override.

#### Scenario: A first visit uses an unsupported browser language

- **WHEN** a signed-out visitor's browser languages are all unsupported
- **THEN** the interface is in English

#### Scenario: A French label at narrow width

- **WHEN** the viewport is 320 CSS pixels wide in French
- **THEN** every tab label is fully visible without truncation or overlap

### Requirement: Accessible dialogs

Dialogs SHALL trap focus, close on Escape and browser Back, and return focus to the control that opened them.

#### Scenario: Back closes a dialog

- **WHEN** a read-only dialog was opened from a grid card and the user presses browser Back
- **THEN** the dialog closes, focus returns to that card and the grid is unchanged

### Requirement: Identity change hygiene

The app SHALL discard cached private data when the signed-in identity changes or ends.

#### Scenario: Sign-out

- **WHEN** a user signs out
- **THEN** cached queries are cleared and the next session sees no previous user's data
