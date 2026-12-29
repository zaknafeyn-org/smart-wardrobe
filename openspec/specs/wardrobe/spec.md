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

### Requirement: Revision-checked editing

An edit SHALL name the revision it was based on and SHALL fail without changing anything when the item changed since, and SHALL update the item, its tags and its colors in one transaction.

#### Scenario: Two sessions edit the same item

- **WHEN** a second session saves an edit based on an outdated revision
- **THEN** the save fails with a stale reason and the first session's values remain

### Requirement: Stable paging

Loading more items SHALL continue strictly after the last item of the current sort order using the complete sort tuple and the item id, and a change of filter or sort SHALL discard loaded pages and in-flight requests of the previous selection.

#### Scenario: Items share a sort value

- **WHEN** several items have the same created time and pages split between them
- **THEN** walking all pages yields every item exactly once

#### Scenario: Filters change while a request is in flight

- **WHEN** a filter changes before the previous response arrives
- **THEN** only results of the newest filter are shown

### Requirement: Selection and sign-out hygiene

The grid's accepted session persistence (filters, loaded batches, scroll) SHALL also keep a multi-selection while the member navigates elsewhere, SHALL clear the selection and scroll position when the filter, sort or view changes, and SHALL remove all of this state on sign-out or when a different member signs in.

#### Scenario: A different member signs in

- **WHEN** a member signs out and another signs in on the same browser
- **THEN** none of the previous filters, search text, selection or loaded items appear

#### Scenario: The list changes under a selection

- **WHEN** a member changes a filter while items are selected
- **THEN** the selection is cleared so a bulk action cannot reach items that are no longer shown

### Requirement: Common color swatches when editing
The edit view SHALL present each common color as a color swatch in place of its visible name, and SHALL keep the translated name as the control's accessible name and pointer tooltip.

#### Scenario: Choosing a common color
- **WHEN** an owner opens the edit view
- **THEN** each common color shows a checkbox followed by its swatch, and hovering shows the color name.

#### Scenario: Multicolor
- **WHEN** the multicolor option is shown
- **THEN** its swatch is a round gradient of several colors.

#### Scenario: Using a screen reader
- **WHEN** a screen reader reaches a common color
- **THEN** it announces the translated color name and whether it is selected.
