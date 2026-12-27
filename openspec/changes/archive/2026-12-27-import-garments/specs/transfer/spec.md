## ADDED Requirements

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
