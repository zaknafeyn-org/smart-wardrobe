## ADDED Requirements

### Requirement: A restore adds records and never overwrites

A restore SHALL validate the whole backup before any record changes, SHALL add records with new ids to the signed-in member's account, SHALL never change or delete a record it did not create and SHALL never restore identity, roles, tokens, links, invitations, audit data or quotas.

#### Scenario: A backup is restored into a second account

- **WHEN** a full backup is restored into another account
- **THEN** garments, archived garments, categories, labels and both versions of every outfit exist with new ids and the same editable placements, and the account's permissions and limits are unchanged

#### Scenario: A damaged backup is refused

- **WHEN** a picture is missing or does not match its checksum, or backup.json does not match checksums.txt
- **THEN** no record is created, or the restore stops at that picture without storing it

#### Scenario: A name already exists

- **WHEN** a backup dictionary entry has the same name as one the account has
- **THEN** the member chooses to reuse the existing entry or add the backup's under a distinguishing name, and nothing is merged silently

### Requirement: A restore resumes and can be undone

A restore SHALL record the ids it maps or creates, SHALL continue an interrupted restore of the same backup without duplicating records and SHALL remove only the records it created, after confirmation.

#### Scenario: A restore is interrupted

- **WHEN** a restore stops part way and the same backup is restored again
- **THEN** it continues from the recorded state and the account holds each record once

#### Scenario: A restore is removed

- **WHEN** the member confirms removal of a restore
- **THEN** the garments, outfits and labels that restore created are removed, anything else is kept and records still in use are counted and reported
