## ADDED Requirements

### Requirement: Deletion requires a recent sign-in and the typed email

The service SHALL delete an account only for a caller whose last sign-in was within five minutes and who typed their account email, SHALL refuse the sole active admin, and SHALL make the account unavailable to private requests and public links as soon as deletion starts.

#### Scenario: The sign-in is older than five minutes

- **WHEN** a deletion is requested with an older sign-in
- **THEN** it is refused and nothing is changed

#### Scenario: A deleted account is re-admitted

- **WHEN** a deleted person signs in again
- **THEN** they are not admitted unless an admin adds them again

### Requirement: Erasure leaves the capacity books balanced

Erasure SHALL delete stored objects through the Storage API and confirm them gone before correcting global counters, and SHALL be safe to repeat at every step.

#### Scenario: Erasure runs twice

- **WHEN** the same erasure runs again after it finished
- **THEN** no counter is subtracted twice and no error is raised
