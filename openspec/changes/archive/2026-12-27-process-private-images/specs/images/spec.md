## ADDED Requirements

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
