## ADDED Requirements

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
