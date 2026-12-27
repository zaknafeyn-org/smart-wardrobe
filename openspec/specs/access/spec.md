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

### Requirement: Role integrity

Roles, membership status, allowlist and invitation records SHALL change only through audited server-side operations, and no client SHALL promote itself.

#### Scenario: An active user tries to become admin

- **WHEN** an active user updates their own membership role through the API
- **THEN** the request is denied and the role is unchanged

#### Scenario: A non-admin creates an invitation

- **WHEN** a non-admin calls the invitation function
- **THEN** it fails and no invitation exists

### Requirement: Session teardown

The service SHALL end existing sessions when a membership leaves the active state and deny private requests until it is active again.

#### Scenario: A member is suspended

- **WHEN** an active member is suspended
- **THEN** that user's sessions are removed and private reads return nothing
