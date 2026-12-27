## ADDED Requirements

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
