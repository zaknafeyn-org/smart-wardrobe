# images Specification

## Purpose

Prepare optimized assets and detect exact duplicates for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Processing

The client SHALL accept PNG, WebP and JPEG, normalize orientation, offer crop, quarter turns, horizontal flip and transparent trimming, and store optimized WebP plus thumbnail only.

#### Scenario: An opaque jpeg is selected

- **WHEN** an opaque JPEG is selected
- **THEN** a nonblocking warning appears before upload

#### Scenario: A transparent png is processed

- **WHEN** a transparent PNG is processed
- **THEN** alpha survives optimization and the original file is never persisted remotely

### Requirement: Review

The app SHALL support one image per garment, multiple file selection, individual overrides and owner-scoped exact duplicate suggestions.

#### Scenario: Three files share a category and one matches an existing source hash

- **WHEN** three files share a category and one matches an existing source hash
- **THEN** the review allows skipping that file and editing the other rows independently

#### Scenario: The source exceeds 20 mib or cannot be decoded

- **WHEN** the source exceeds 20 MiB or cannot be decoded
- **THEN** the row shows a recoverable error without consuming capacity

### Requirement: Server verification

The upload handler SHALL accept only the authenticated owner's WebP image and thumbnail, verify actual signature, byte count, dimensions and alpha, and reject excessive input before expensive processing.

#### Scenario: A non-WebP body is sent

- **WHEN** a client sends a PNG or truncated body as the optimized image
- **THEN** the request is rejected before any reservation or storage write

### Requirement: Private delivery

Stored images SHALL live in a private bucket with no client write access and SHALL be readable only by their active owner.

#### Scenario: Another member requests an object

- **WHEN** a different member requests an object under another owner's prefix
- **THEN** access is denied

### Requirement: Batch upload under rate limits

A multi-file upload SHALL send files one at a time, SHALL pause a rate-limited file and resume it with the same operation key, and SHALL NOT create a second item when a request is repeated.

#### Scenario: A batch exceeds the per-minute upload limit

- **WHEN** a batch is larger than the number of uploads allowed per minute
- **THEN** the remaining files wait, then complete, and every file produces exactly one item

#### Scenario: A limit stops the batch

- **WHEN** the item or byte limit is reached during a batch
- **THEN** the batch stops, finished files stay, and unsent files remain ready

### Requirement: Own-data suggestions

The review SHALL suggest tags and brands from the owner's own garments of the chosen category and SHALL NOT use other owners' data.

#### Scenario: A category has used tags

- **WHEN** a row's category contains garments with tags and brands
- **THEN** the most used tags and brands are offered as one-tap choices and are saved with the new item
