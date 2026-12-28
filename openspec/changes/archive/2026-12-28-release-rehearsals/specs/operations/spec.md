## ADDED Requirements

### Requirement: Release record
A release SHALL be started manually for a chosen commit and SHALL produce a record of the commit, the migration state, the check results, the backup reference supplied by the operator, the changelog since the previous release and the rollback steps. Production changes SHALL wait for explicit approval after the record exists.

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
