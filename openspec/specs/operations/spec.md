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

### Requirement: Deletion requires a recent sign-in and the typed email

The service SHALL delete an account only for a caller whose last sign-in was within five minutes and who typed their account email, SHALL refuse the sole active admin, and SHALL make the account unavailable to private requests and public links as soon as deletion starts.

#### Scenario: The sign-in is older than five minutes

- **WHEN** a deletion is requested with an older sign-in
- **THEN** it is refused and nothing is changed

#### Scenario: A deleted account is re-admitted

- **WHEN** a deleted person signs in again
- **THEN** they are not admitted unless an admin adds them again

### Requirement: Erasure leaves the capacity books balanced

Erasure SHALL delete stored objects through the Storage API and confirm them gone before correcting global counters, and SHALL be safe to repeat at every step.

#### Scenario: Erasure runs twice

- **WHEN** the same erasure runs again after it finished
- **THEN** no counter is subtracted twice and no error is raised
