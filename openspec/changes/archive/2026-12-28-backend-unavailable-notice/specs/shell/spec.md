## ADDED Requirements

### Requirement: Backend unavailable notice
When the device is online but requests to the backend fail without an answer or with a server error, the app SHALL show a status notice that the service is unavailable, SHALL offer a retry, SHALL keep what is on screen, and SHALL remove the notice after the next successful request.

#### Scenario: The service stops answering
- **WHEN** an online device's request to the backend fails
- **THEN** the unavailable notice appears with a Retry action and the offline notice does not

#### Scenario: The service recovers
- **WHEN** a later request succeeds
- **THEN** the unavailable notice disappears

#### Scenario: The device is offline
- **WHEN** the device has no connection
- **THEN** only the existing offline notice is shown
