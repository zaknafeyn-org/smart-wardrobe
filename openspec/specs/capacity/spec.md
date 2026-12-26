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
