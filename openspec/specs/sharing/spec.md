# sharing Specification

## Purpose

Publish field-limited live views for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Projection

Each link SHALL display a flattened published image and only explicitly enabled fields.

#### Scenario: One link includes sizes and a second excludes them

- **WHEN** one link includes sizes and a second excludes them
- **THEN** only the first response contains sizes even in raw JSON

#### Scenario: A new publication or garment revision invalidates the render

- **WHEN** a new publication or garment revision invalidates the render
- **THEN** the next view uses current content or a refresh state without stale bytes

### Requirement: Revocation

The public endpoint SHALL recheck token, expiry, ownership status and revocation on every fetch.

#### Scenario: A link expires or the outfit is deleted

- **WHEN** a link expires or the outfit is deleted
- **THEN** both image and metadata requests become unavailable

#### Scenario: A viewer opens a valid link without signing in

- **WHEN** a viewer opens a valid link without signing in
- **THEN** no source asset URL, email, storage location or private note is disclosed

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

### Requirement: Owners scope and revoke their links

The owner SHALL choose, per link, which optional fields are shown, an optional expiry and a download preference, SHALL be warned that future values and publications become visible, SHALL see the address of a new link only once and SHALL revoke a link only after confirming.

#### Scenario: Two links are created with different fields

- **WHEN** the owner creates one link with the defaults and another that adds sizes
- **THEN** each link shows only its own fields and the list shows each link's fields and status without its address

#### Scenario: The link cap is reached

- **WHEN** the owner creates a link while at the limit of active links
- **THEN** the screen explains the limit and no link is created

### Requirement: Links follow the publication

A link SHALL keep working when its outfit is republished and SHALL be removed when its publication is removed without replacement; the deletion preview SHALL name the live links that would stop working and a link created after the preview SHALL stop the removal.

#### Scenario: A garment deletion empties a publication

- **WHEN** a permanent garment deletion would leave an outfit's publication empty
- **THEN** the preview counts its live links and, after consent, the links are removed with the publication
