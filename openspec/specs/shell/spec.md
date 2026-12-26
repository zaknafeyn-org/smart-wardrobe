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
