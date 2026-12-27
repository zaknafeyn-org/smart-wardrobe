# catalog Specification

## Purpose

Maintain a two-level personal taxonomy for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Classification

Each garment SHALL reference exactly one owner category and optionally one matching child.

#### Scenario: A parent with direct and nested items is selected

- **WHEN** a parent with direct and nested items is selected
- **THEN** all its items appear and selecting a child narrows results to that child

#### Scenario: A write supplies a child of another parent

- **WHEN** a write supplies a child of another parent
- **THEN** the transaction rejects it without partial changes

### Requirement: Organization

Owners SHALL create, rename, reorder and remove categories and children and manage storage locations and shared tags.

#### Scenario: A populated category is removed

- **WHEN** a populated category is removed
- **THEN** the owner must confirm reassignment of active and archived items before deletion

#### Scenario: A location is renamed

- **WHEN** a location is renamed
- **THEN** all references show the new name and the location ID is unchanged

### Requirement: One-time seeding

The service SHALL seed the default categories and children for an owner exactly once and SHALL NOT restore defaults the owner removed.

#### Scenario: A removed default after sign-in

- **WHEN** an owner removes a seeded category and signs in again
- **THEN** the category does not reappear

### Requirement: Unique sibling names

Owner-defined category, child, tag, location and color names SHALL be unique among their siblings after case and whitespace normalization.

#### Scenario: A duplicate name differing only by case

- **WHEN** an owner creates or renames a category to a name that matches a sibling ignoring case and extra spaces
- **THEN** the write is rejected and nothing changes

### Requirement: Ordering integrity

Reordering SHALL be atomic and SHALL reject a submitted order that is not exactly the current sibling set.

#### Scenario: A stale order

- **WHEN** two sessions reorder and the second submits a list missing a newly added sibling
- **THEN** the second request is rejected and the stored order is unchanged

### Requirement: Reassignment on removal

Removing a category or child that has active or archived garments SHALL require a valid destination and SHALL move all those garments in the same transaction.

#### Scenario: Removal without destination

- **WHEN** a populated category is removed with no destination
- **THEN** the request fails and the category and its garments are unchanged

#### Scenario: Removal with destination

- **WHEN** a populated category is removed with a destination category
- **THEN** its active and archived garments all move to the destination and the category is gone

#### Scenario: Removing a child

- **WHEN** a populated child is removed and only a parent is given as destination
- **THEN** its garments become direct items of that parent
