## ADDED Requirements

### Requirement: The worker stores the shell only

The service worker SHALL cache only the application's own build output and SHALL NOT store any response from the data, storage or function services; all private requests SHALL bypass the browser HTTP cache.

#### Scenario: A signed-in session ends

- **WHEN** a user signs out and another identity opens the app
- **THEN** no private response from the previous session is available from the worker or the HTTP cache

### Requirement: Updates never interrupt unsaved work

A new app version SHALL be offered with a notice and SHALL NOT reload the page by itself.

#### Scenario: A new version is ready during an edit

- **WHEN** a new version is installed while the editor has unsaved changes
- **THEN** the editor keeps running and a reload notice appears

### Requirement: Back after sign-out shows nothing private

A page restored from history after sign-out SHALL show the sign-in screen and SHALL make no private request.

#### Scenario: Back after sign-out

- **WHEN** a user signs out and presses Back
- **THEN** no garment, outfit or account text is visible
