# shell Specification

## Purpose

Provide an installable mobile-first interface for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Navigation

The app SHALL show bottom tabs for Clothes, Outfits, Collections and Profile with icons above translated labels.

#### Scenario: A user opens collections

- **WHEN** a user opens Collections
- **THEN** the shell remains usable and no collection controls appear

#### Scenario: A user opens an item and presses back

- **WHEN** a user opens an item and presses Back
- **THEN** the read-only modal closes and focus and scroll return to the grid

### Requirement: Preferences

The app SHALL preserve per-user names, language, light or dark or system theme, borders, card labels, column counts and batch size.

#### Scenario: A new user signs in

- **WHEN** a new user signs in
- **THEN** Google name and email appear with editable first and last names and read-only identity email

#### Scenario: The user changes from english to ukrainian or french

- **WHEN** the user changes from English to Ukrainian or French
- **THEN** default taxonomy translates and custom names remain unchanged

### Requirement: Connectivity

The PWA SHALL require a connection for private data and saves.

#### Scenario: An autosave loses connectivity

- **WHEN** an autosave loses connectivity
- **THEN** the editor shows unsaved changes and offers retry without publishing

#### Scenario: The app is installed and launched online

- **WHEN** the app is installed and launched online
- **THEN** the proper app shell opens with safe-area spacing and sign-in recovery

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
