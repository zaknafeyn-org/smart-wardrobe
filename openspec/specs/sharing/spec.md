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
