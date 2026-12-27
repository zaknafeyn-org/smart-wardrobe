## MODIFIED Requirements

### Requirement: Publication

The app SHALL autosave nonempty private drafts and explicitly publish only named outfits with at least one layer. Editing a published outfit SHALL create or update only its draft; the published version SHALL stay byte-identical until it is republished.

#### Scenario: An existing outfit has an unpublished draft

- **WHEN** an existing outfit has an unpublished draft
- **THEN** the main grid and public links show the last publication

#### Scenario: A second tab saves an obsolete revision

- **WHEN** a second tab saves an obsolete revision
- **THEN** the server rejects it and the editor offers recovery without silently overwriting

#### Scenario: A published outfit is edited and saved

- **WHEN** a member changes a published outfit and the draft is saved
- **THEN** the grid and the published view still show the last publication, byte for byte

### Requirement: Discovery

The app SHALL show linked outfit previews with a count on clothing detail, list drafts that reference the garment apart as private, and offer filtering by one or more garments where any selected garment matches by default and all of them can be required. Use SHALL be counted from published outfits only. Duplicating an outfit SHALL be safe to retry.

#### Scenario: A user follows view all outfits from a shirt

- **WHEN** a user follows View all outfits from a shirt
- **THEN** the result contains published outfits referencing that shirt

#### Scenario: A user duplicates an outfit containing archived pieces

- **WHEN** a user duplicates an outfit containing archived pieces
- **THEN** a new private draft omits those pieces with a warning and duplication fails if none remain

#### Scenario: A garment appears only in a draft

- **WHEN** a garment is referenced only by a draft
- **THEN** it is listed as unused, the published strip does not show that outfit, and the draft appears in a separate private section

#### Scenario: A duplicate request is repeated

- **WHEN** the same duplicate request is sent again after it succeeded
- **THEN** the first answer is returned and only one copy exists

### Requirement: Previews are accounted and retired

A preview SHALL be charged as stored bytes to the owner and the shared ceiling without using an item slot, SHALL be retired when it is replaced by a new publication, when its outfit is deleted or when it was never published, and SHALL be marked outdated until it is refreshed when a garment it shows has a different image.

#### Scenario: An outfit is republished

- **WHEN** a published outfit is published again
- **THEN** the previous preview stops counting against the owner and its objects are deleted

#### Scenario: A garment image is replaced after publication

- **WHEN** a garment image of a published outfit is replaced
- **THEN** the grid shows the existing preview marked as outdated until the preview is refreshed

## ADDED Requirements

### Requirement: Garment use from publications

Garment lists SHALL filter by used or unused and sort by most or least used, counting the distinct published outfits that contain the garment, with a deterministic identifier tie-breaker and stable paging.

#### Scenario: A garment is in two publications and one draft

- **WHEN** a garment is in two published outfits and one draft
- **THEN** its use count is two

## REMOVED Requirements

### Requirement: Drafts leave publications untouched

**Reason**: The rule is part of the accepted Publication requirement, which now states the byte-identical guarantee itself; keeping both duplicated one requirement under two names.
**Migration**: Publication carries the guarantee and the scenario "A published outfit is edited and saved"; nothing else changes.
