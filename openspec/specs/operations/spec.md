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

### Requirement: Administrative guards
Administrative changes SHALL be audited, SHALL NOT let an admin change their own role or status, SHALL NOT leave the service without an active admin even under concurrent requests, and SHALL expose only identifiers, role, status, limits and counters of other members.

#### Scenario: Two admins demote each other at once
- **WHEN** two admins concurrently demote each other
- **THEN** exactly one succeeds and an active admin remains

#### Scenario: An admin changes another member's limit
- **WHEN** an admin changes a member's limit
- **THEN** the change is audited and no garment, outfit, link or image of that member is readable by the admin

### Requirement: Capacity visibility
Profile SHALL show global usage against the ceiling and warn from 80% and again from 90%.

#### Scenario: Usage passes 80 percent
- **WHEN** stored and reserved bytes exceed 80% of the global ceiling
- **THEN** the admin screen shows a warning
