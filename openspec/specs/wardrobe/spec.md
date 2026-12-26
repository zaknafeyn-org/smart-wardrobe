# wardrobe Specification

## Purpose

Browse and maintain clothes for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Grid
The app SHALL support configurable grids, load more, filter combinations, sorting, read-only detail and a separate edit action.

#### Scenario: Spring and summer and blue and black are selected
- **WHEN** spring and summer and blue and black are selected
- **THEN** results match either season and either color with both groups required

#### Scenario: A user leaves and returns within the session
- **WHEN** a user leaves and returns within the session
- **THEN** filters, loaded batches and scroll persist until reset or a new session

### Requirement: Bulk actions
Owners SHALL update category, tags, seasons and location, archive and restore selected items.

#### Scenario: An owner removes one tag in bulk
- **WHEN** an owner removes one tag in bulk
- **THEN** other tags remain intact and unselected garments are unchanged

#### Scenario: The selection includes a foreign id
- **WHEN** the selection includes a foreign ID
- **THEN** the write fails without changing any selected row
