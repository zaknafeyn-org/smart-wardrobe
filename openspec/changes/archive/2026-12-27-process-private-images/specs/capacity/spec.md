## ADDED Requirements

### Requirement: Stable capacity errors

Upload operations SHALL fail with a stable machine-readable reason for item limit, byte limit, global ceiling, rate limit, expired reservation and invalid image, and SHALL NOT write any storage object when the reservation is refused.

#### Scenario: The owner is at the item limit

- **WHEN** an owner at the item limit requests an upload
- **THEN** the request fails with the item-limit reason and no object is written

### Requirement: Abandoned reservation recovery

Cleanup SHALL delete the staged objects of an expired reservation through the Storage API, confirm they are gone and only then release the reserved capacity, so that a later upload can succeed.

#### Scenario: An upload is abandoned before finalize

- **WHEN** an upload stops after its objects were written and the reservation expires
- **THEN** capacity stays charged until cleanup confirms deletion, and a retry succeeds afterwards
