## ADDED Requirements

### Requirement: Owners scope and revoke their links

The owner SHALL choose, per link, which optional fields are shown, an optional expiry and a download preference, SHALL be warned that future values and publications become visible, SHALL see the address of a new link only once and SHALL revoke a link only after confirming.

#### Scenario: Two links are created with different fields

- **WHEN** the owner creates one link with the defaults and another that adds sizes
- **THEN** each link shows only its own fields and the list shows each link's fields and status without its address

#### Scenario: The link cap is reached

- **WHEN** the owner creates a link while at the limit of active links
- **THEN** the screen explains the limit and no link is created

### Requirement: Links follow the publication

A link SHALL keep working when its outfit is republished and SHALL be removed when its publication is removed without replacement; the deletion preview SHALL name the live links that would stop working and a link created after the preview SHALL stop the removal.

#### Scenario: A garment deletion empties a publication

- **WHEN** a permanent garment deletion would leave an outfit's publication empty
- **THEN** the preview counts its live links and, after consent, the links are removed with the publication
