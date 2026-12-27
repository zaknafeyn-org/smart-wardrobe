# capacity Specification

## Purpose

Enforce adjustable personal and global quotas for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Reservations

The backend SHALL enforce count and byte limits across concurrent uploads using server-verified sizes.

#### Scenario: Two clients attempt to claim the last slot

- **WHEN** two clients attempt to claim the last slot
- **THEN** only one garment commits and orphan cleanup releases the other reservation

#### Scenario: A reservation expires with a staged object

- **WHEN** a reservation expires with a staged object
- **THEN** capacity stays charged until cleanup confirms deletion

### Requirement: Reduced limits

The system SHALL preserve existing content after a quota reduction and block positive growth in an exceeded dimension.

#### Scenario: A user over the storage limit edits a tag or replaces an image with a smaller one

- **WHEN** a user over the storage limit edits a tag or replaces an image with a smaller one
- **THEN** the operation succeeds subject to physical staging capacity

#### Scenario: A new upload crosses the global ceiling

- **WHEN** a new upload crosses the global ceiling
- **THEN** it fails before storage writes and the user sees the capacity reason

### Requirement: Stable capacity errors

Upload operations SHALL fail with a stable machine-readable reason for item limit, byte limit, global ceiling, rate limit, expired reservation and invalid image, and SHALL NOT write any storage object when the reservation is refused.

#### Scenario: The owner is at the item limit

- **WHEN** an owner at the item limit requests an upload
- **THEN** the request fails with the item-limit reason and no object is written

### Requirement: Abandoned reservation recovery

Cleanup SHALL delete the staged objects of an expired reservation through the Storage API, confirm they are gone and only then release the reserved capacity, so that a later upload can succeed.

#### Scenario: An upload is abandoned before finalize

- **WHEN** an upload stops after its objects were written and the reservation expires
- **THEN** capacity stays charged until cleanup confirms deletion, and a retry succeeds afterwards
