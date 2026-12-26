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
