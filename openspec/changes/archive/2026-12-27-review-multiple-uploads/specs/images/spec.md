## ADDED Requirements

### Requirement: Batch upload under rate limits

A multi-file upload SHALL send files one at a time, SHALL pause a rate-limited file and resume it with the same operation key, and SHALL NOT create a second item when a request is repeated.

#### Scenario: A batch exceeds the per-minute upload limit

- **WHEN** a batch is larger than the number of uploads allowed per minute
- **THEN** the remaining files wait, then complete, and every file produces exactly one item

#### Scenario: A limit stops the batch

- **WHEN** the item or byte limit is reached during a batch
- **THEN** the batch stops, finished files stay, and unsent files remain ready

### Requirement: Own-data suggestions

The review SHALL suggest tags and brands from the owner's own garments of the chosen category and SHALL NOT use other owners' data.

#### Scenario: A category has used tags

- **WHEN** a row's category contains garments with tags and brands
- **THEN** the most used tags and brands are offered as one-tap choices and are saved with the new item
