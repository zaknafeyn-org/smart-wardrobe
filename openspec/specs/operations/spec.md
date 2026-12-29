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

### Requirement: Release record
An operator-started release SHALL be started manually for a chosen commit and SHALL produce a record of the commit, the migration state, the check results, the backup reference supplied by the operator, the changelog since the previous release and the rollback steps. Production changes made by that release SHALL wait for explicit approval after the record exists. Automatic deployment on merge is governed by the merge requirements.

#### Scenario: A release is requested for a commit
- **WHEN** an operator starts the release for a commit
- **THEN** every check runs on that commit and the record is produced before any approval is requested

#### Scenario: A check fails
- **WHEN** any check fails
- **THEN** no approval is requested and no production step runs

### Requirement: Preview isolation
A preview or local build SHALL NOT start with production backend settings, and no browser variable SHALL carry an elevated credential.

#### Scenario: A preview resolves to production
- **WHEN** a preview build is configured with the production backend address
- **THEN** the build fails before producing output

#### Scenario: A browser variable names a secret
- **WHEN** a browser-exposed variable carries a service or secret key
- **THEN** the build fails

### Requirement: Rehearsals
Before a release the operator SHALL be able to prove a fresh install, an upgrade from the previous release with existing data, and a restore of database and stored objects from a backup, each against local services only.

#### Scenario: Upgrade with data
- **WHEN** the previous release schema holds data and all later migrations are applied
- **THEN** the data is intact and the schema equals a fresh install

#### Scenario: Restore
- **WHEN** a backup of the database and objects is restored into an emptied local stack
- **THEN** records and object contents match the backup

### Requirement: Merge is a release
Reaching the default branch SHALL be treated as a production release. A change SHALL reach it only through a pull request whose required checks passed on an up-to-date head, merged by a maintainer's decision.

#### Scenario: Checks have not passed
- **WHEN** a pull request's required check is failing, pending or out of date
- **THEN** the repository refuses the merge.

### Requirement: No unattended merge
Software agents SHALL NOT merge into the default branch without a maintainer's decision for that change.

#### Scenario: A factory draft is verified
- **WHEN** a factory draft is reported verified
- **THEN** it stays unmerged until a maintainer decides to merge it.
