# transfer Specification

## Purpose

Import, export and restore portable wardrobe data for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Import

The app SHALL validate the ZIP manifest, preview row errors, missing categories, duplicates and quotas before writes.

#### Scenario: One valid and one invalid row are submitted

- **WHEN** one valid and one invalid row are submitted
- **THEN** the valid row may commit and the invalid row is downloadable as an error report

#### Scenario: A new category is required

- **WHEN** a new category is required
- **THEN** creation requires approval and declining it leaves dependent rows unimported

### Requirement: Portability

The app SHALL export clothing CSV with assets, rendered outfits, or a complete versioned backup with editable compositions.

#### Scenario: A backup is restored into another account

- **WHEN** a backup is restored into another account
- **THEN** new IDs preserve relationships without transferring roles, invitations, links or quotas

#### Scenario: An unsupported backup version is loaded

- **WHEN** an unsupported backup version is loaded
- **THEN** validation stops before any data is written

### Requirement: Garment archives are read safely

The importer SHALL read a garment ZIP only within fixed limits and SHALL refuse the whole archive when an entry is unsafe or a limit is exceeded.

#### Scenario: An entry would escape the archive

- **WHEN** an entry path is absolute, contains a parent segment or backslash, or repeats another path after normalization
- **THEN** the archive is refused and nothing is imported

#### Scenario: An archive hides a symlink, encryption or a nested archive

- **WHEN** an entry is a symlink, is encrypted, is itself an archive or is an executable format
- **THEN** the archive is refused

#### Scenario: Declared sizes lie

- **WHEN** an entry inflates to more bytes than the archive declares or than the limits allow
- **THEN** inflating stops at the limit and the archive is refused

### Requirement: Imported labels are matched, never guessed

The importer SHALL match category, subcategory, tag, location and color labels to the owner's entries case-insensitively, SHALL refuse ambiguous matches and SHALL create new labels only after explicit approval.

#### Scenario: A canonical seed name is used

- **WHEN** a row names a seeded category by its English name
- **THEN** it matches that category whatever the interface language

#### Scenario: A new label is declined

- **WHEN** the member does not approve a new label
- **THEN** rows that need it stay unimported with a row-level outcome and the others still import

### Requirement: Imports are retryable row by row

The importer SHALL give every row a persistent operation key, run at most three uploads at once, report each row's outcome and retry only failed rows.

#### Scenario: A row fails

- **WHEN** an upload fails for one row
- **THEN** the other rows are unaffected, the failure is listed with a stable code and an errors.csv can be downloaded

#### Scenario: A retry after a lost answer

- **WHEN** a row is retried with the same operation key
- **THEN** the item is not created twice

### Requirement: Exports are portable and safe to open

Exports SHALL contain only the member's own wardrobe data, SHALL escape spreadsheet formula prefixes reversibly and SHALL never include identity, roles, tokens, links, invitations, audit data, quotas or storage URLs.

#### Scenario: A garment export is imported again

- **WHEN** a garment ZIP is exported and imported into an empty account
- **THEN** the same garments appear with the same names, categories, tags, seasons, sizes and notes, including values that start with a formula character

#### Scenario: A large wardrobe is exported

- **WHEN** more than 100 active garments are exported
- **THEN** the export is split into numbered ZIP files of at most 100 garments, each importable

#### Scenario: Drafts are excluded from rendered outfits

- **WHEN** rendered outfits are exported
- **THEN** only published outfits appear and an outdated preview is marked as outdated

### Requirement: The backup is validated before use

A full backup SHALL declare format and version, SHALL be validated by one shared schema including references, hashes and composition bounds, and an unsupported version SHALL be refused before anything else is read.

#### Scenario: A backup references something missing

- **WHEN** a garment names a category, asset or tag that is not in the file
- **THEN** validation fails with the offending collection and id

#### Scenario: A backup contains archived garments

- **WHEN** a full backup is made
- **THEN** archived garments and the compositions that reference them are included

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

### Requirement: Import offers background removal
The import review SHALL, before any write, preview the background removal on sample photos of the archive with the original beside the result and offer one switch, on by default, to keep every photo's background instead. Each imported row SHALL report whether its background was removed, kept or could not be removed.

#### Scenario: An archive of photos on a plain wall is opened
- **WHEN** an archive whose photos have plain backgrounds is opened for import
- **THEN** the review shows samples without their background beside the originals and the switch is on

#### Scenario: A member keeps the backgrounds
- **WHEN** the member turns the switch off and starts the import
- **THEN** every photo is stored as it is and nothing is cut

#### Scenario: One photo cannot be separated
- **WHEN** one photo of the archive has a busy background
- **THEN** that row imports unchanged, its result says the background could not be removed, and the other rows are unaffected

#### Scenario: A failed row is retried
- **WHEN** a failed row is retried with the same switch position
- **THEN** it is uploaded again with the same operation and cannot create a second item

### Requirement: Import applies the tolerance control
The import review SHALL offer the background tolerance slider and the enclosed-areas option for the whole archive, SHALL update its sample previews while the slider moves, and SHALL use the chosen values for every row.

#### Scenario: A halo remains on the samples
- **WHEN** a member moves the slider in the import review
- **THEN** the sample photos update and every imported row uses that value

#### Scenario: A retry after a changed value
- **WHEN** a failed row is retried with the same values
- **THEN** it is uploaded again with the same operation and cannot create a second item
