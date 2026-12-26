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
