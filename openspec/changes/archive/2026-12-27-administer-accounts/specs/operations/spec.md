## ADDED Requirements

### Requirement: Administrative guards

Administrative changes SHALL be audited, SHALL NOT let an admin change their own role or status, SHALL NOT leave the service without an active admin even under concurrent requests, and SHALL expose only identifiers, role, status, limits and counters of other members.

#### Scenario: Two admins demote each other at once

- **WHEN** two admins concurrently demote each other
- **THEN** exactly one succeeds and an active admin remains

#### Scenario: An admin changes another member's limit

- **WHEN** an admin changes a member's limit
- **THEN** the change is audited and no garment, outfit, link or image of that member is readable by the admin

### Requirement: Capacity visibility

Profile SHALL show global usage against the ceiling and warn from 80% and again from 90%.

#### Scenario: Usage passes 80 percent

- **WHEN** stored and reserved bytes exceed 80% of the global ceiling
- **THEN** the admin screen shows a warning
