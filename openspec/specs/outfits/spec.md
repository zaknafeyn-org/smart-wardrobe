# outfits Specification

## Purpose

Maintain editable drafts and published looks for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Publication
The app SHALL autosave nonempty private drafts and explicitly publish only named outfits with at least one layer.

#### Scenario: An existing outfit has an unpublished draft
- **WHEN** an existing outfit has an unpublished draft
- **THEN** the main grid and public links show the last publication

#### Scenario: A second tab saves an obsolete revision
- **WHEN** a second tab saves an obsolete revision
- **THEN** the server rejects it and the editor offers recovery without silently overwriting

### Requirement: Discovery
The app SHALL show linked outfit previews on clothing detail and offer filtering by one or more garments.

#### Scenario: A user follows view all outfits from a shirt
- **WHEN** a user follows View all outfits from a shirt
- **THEN** the result contains published outfits referencing that shirt

#### Scenario: A user duplicates an outfit containing archived pieces
- **WHEN** a user duplicates an outfit containing archived pieces
- **THEN** a new private draft omits those pieces with a warning and duplication fails if none remain

### Requirement: Idempotent draft saves
Saving a draft SHALL be safe to retry: repeating a save with the same operation key SHALL return the revision of the first attempt without a second write, and a save from an out-of-date revision SHALL be rejected without changing the draft.

#### Scenario: A response is lost and the save is retried
- **WHEN** the editor repeats a save whose acknowledgement never arrived
- **THEN** the draft is stored once and the editor learns the saved revision

#### Scenario: A draft was deleted on another device
- **WHEN** an autosave arrives for an outfit that no longer exists
- **THEN** the outfit is not recreated and the editor offers to save the work as a separate copy

### Requirement: Drafts leave publications untouched
Editing a published outfit SHALL create or update only its draft; the published version SHALL stay byte-identical until it is republished.

#### Scenario: A published outfit is edited and saved
- **WHEN** a member changes a published outfit and the draft is saved
- **THEN** the grid and the published view still show the last publication
