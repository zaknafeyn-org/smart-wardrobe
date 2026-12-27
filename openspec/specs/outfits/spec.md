# outfits Specification

## Purpose

Maintain editable drafts and published looks for Smart Wardrobe across mobile and desktop sessions.

## Requirements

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

### Requirement: Idempotent draft saves

Saving a draft SHALL be safe to retry: repeating a save with the same operation key SHALL return the revision of the first attempt without a second write, and a save from an out-of-date revision SHALL be rejected without changing the draft.

#### Scenario: A response is lost and the save is retried

- **WHEN** the editor repeats a save whose acknowledgement never arrived
- **THEN** the draft is stored once and the editor learns the saved revision

#### Scenario: A draft was deleted on another device

- **WHEN** an autosave arrives for an outfit that no longer exists
- **THEN** the outfit is not recreated and the editor offers to save the work as a separate copy

### Requirement: Atomic publication with a matching preview

Publishing SHALL promote the draft together with a preview prepared for exactly that draft revision and its current garment images, require a name and at least one layer, and SHALL change nothing when any condition fails.

#### Scenario: A garment image is replaced after the preview was prepared

- **WHEN** a garment image changes between preparing the preview and publishing
- **THEN** publication is refused, the draft stays a draft and nothing is published

#### Scenario: A publication is retried after a lost answer

- **WHEN** the same publication is requested again after it succeeded
- **THEN** it reports the revision it produced and the outfit is counted once

### Requirement: Previews are accounted and retired

A preview SHALL be charged as stored bytes to the owner and the shared ceiling without using an item slot, SHALL be retired when it is replaced by a new publication, when its outfit is deleted or when it was never published, and SHALL be marked outdated until it is refreshed when a garment it shows has a different image.

#### Scenario: An outfit is republished

- **WHEN** a published outfit is published again
- **THEN** the previous preview stops counting against the owner and its objects are deleted

#### Scenario: A garment image is replaced after publication

- **WHEN** a garment image of a published outfit is replaced
- **THEN** the grid shows the existing preview marked as outdated until the preview is refreshed

### Requirement: Garment use from publications

Garment lists SHALL filter by used or unused and sort by most or least used, counting the distinct published outfits that contain the garment, with a deterministic identifier tie-breaker and stable paging.

#### Scenario: A garment is in two publications and one draft

- **WHEN** a garment is in two published outfits and one draft
- **THEN** its use count is two

### Requirement: Stale previews are refreshed

The owner's client SHALL redraw the preview of a published outfit whose garment images or renderer changed, from its published composition, and the server SHALL accept it only for the images it was drawn from, changing nothing but the preview.

#### Scenario: A garment image is replaced after publication

- **WHEN** the owner opens the Outfits grid after a garment image of a published outfit was replaced
- **THEN** the preview is redrawn from the new image, the outdated mark disappears and the composition, publication time, revision and outfit count are unchanged

#### Scenario: The refresh fails

- **WHEN** a preview cannot be redrawn
- **THEN** it stays marked outdated, the screen says so and offers a retry, and other previews are still refreshed

#### Scenario: Images change again before the refresh lands

- **WHEN** a garment image changes between drawing the preview and storing it
- **THEN** the server refuses the preview and the next visit redraws it

#### Scenario: The outfit is republished while the preview is drawn

- **WHEN** the same garments are republished in a new layout before the refresh lands
- **THEN** the server refuses the old picture and the newer publication keeps its own preview

#### Scenario: A preview is used for the wrong purpose

- **WHEN** a preview prepared for a draft is used to refresh the publication, or one prepared for the publication is used to publish a draft
- **THEN** the server refuses it
