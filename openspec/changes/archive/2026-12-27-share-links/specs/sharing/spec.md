## ADDED Requirements

### Requirement: Link secrets never reach the server

A link secret SHALL be generated in the owner's browser, SHALL be stored only as a SHA-256 digest, SHALL travel in the URL fragment and the request body and SHALL NOT appear in any URL, log or response.

#### Scenario: A link is created

- **WHEN** the owner creates a link
- **THEN** the server receives only the digest and the secret can be shown once

### Requirement: A link shows the publication only

A link SHALL read only the published version, SHALL refuse an unpublished outfit and SHALL show a refresh state, never stale bytes, when the preview no longer matches the garments.

#### Scenario: The draft changes

- **WHEN** the owner edits the draft after publishing
- **THEN** the public view still shows the published content

#### Scenario: A garment image is replaced

- **WHEN** a garment image in the publication is replaced
- **THEN** the link shows a refresh state until the preview is redrawn and then serves the new picture

### Requirement: Every unavailable link looks the same

An invalid, revoked, expired, deleted, suspended-owner or unpublished link SHALL produce one identical response for the metadata and the picture, and anonymous traffic SHALL be rate limited without revealing whether a token exists.

#### Scenario: A link is revoked

- **WHEN** a link is revoked while its page is open
- **THEN** the next metadata and picture requests are unavailable and other links still work
