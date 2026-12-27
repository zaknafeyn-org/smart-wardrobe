## ADDED Requirements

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
