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
