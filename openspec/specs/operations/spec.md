# operations Specification

## Purpose

Manage accounts without wardrobe access for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Administration
Admins SHALL manage allowlist, manually copied invitations, individual limits, new-user defaults, roles, suspension and global capacity from Profile.

#### Scenario: The default item limit is changed
- **WHEN** the default item limit is changed
- **THEN** only subsequently activated users inherit it

#### Scenario: A suspended user reuses a session
- **WHEN** a suspended user reuses a session
- **THEN** private requests fail and existing public links are unavailable

### Requirement: Account removal
A user SHALL be able to permanently delete their own account after fresh verification and confirmation.

#### Scenario: Cleanup is interrupted after revoking access
- **WHEN** cleanup is interrupted after revoking access
- **THEN** a retry resumes deletion of objects, records and authentication identity

#### Scenario: The sole admin requests deletion
- **WHEN** the sole admin requests deletion
- **THEN** the app requires transfer of admin responsibility before proceeding
