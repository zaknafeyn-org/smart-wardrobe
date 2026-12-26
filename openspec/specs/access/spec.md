# access Specification

## Purpose

Control private registration and session access for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Admission
The service SHALL require verified Google identity and either an allowlisted email or a matching single-use invitation valid for seven days.

#### Scenario: An unlisted identity completes oauth without the invitation token
- **WHEN** an unlisted identity completes OAuth without the invitation token
- **THEN** no wardrobe or quota is provisioned and private routes remain inaccessible

#### Scenario: The invited user redeems a valid token twice concurrently
- **WHEN** the invited user redeems a valid token twice concurrently
- **THEN** one transaction consumes it and exactly one membership and seed set exist

### Requirement: Isolation
The service SHALL restrict private data and files to their active owner even for app administrators.

#### Scenario: An admin requests another user's garment by its real id
- **WHEN** an admin requests another user's garment by its real ID
- **THEN** no metadata or image bytes are returned

#### Scenario: An owner signs out on a shared device
- **WHEN** an owner signs out on a shared device
- **THEN** the next session cannot recover cached thumbnails, drafts or selections
