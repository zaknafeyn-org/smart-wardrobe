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
