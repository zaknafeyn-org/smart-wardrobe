## ADDED Requirements

### Requirement: Experimental local cutout

The client SHALL, only when this browser has opted in, offer a smart cutout for a single-upload photo whose plain-wall removal is unavailable. It SHALL run the model on the device from the app's own origin after a digest check, SHALL show a preview with Cancel and Undo, and SHALL leave the original untouched on cancel or failure. With the opt-in off it SHALL request nothing of the model or runtime.

#### Scenario: The opt-in is off

- **WHEN** the opt-in is off and any screen, including the installed service worker, loads
- **THEN** no request is made for the model or the runtime and no smart cutout is offered

#### Scenario: The opt-in is on and the wall is not plain

- **WHEN** the opt-in is on and the plain-wall method reports unavailable
- **THEN** the smart cutout is offered, runs on the device, and shows a before and after preview that Undo reverses

#### Scenario: The cutout runs

- **WHEN** the smart cutout runs
- **THEN** no request to any other origin carries image data and the model's digest was verified first

#### Scenario: Cancelled or failed

- **WHEN** the person cancels, or the model is missing, mismatched or fails
- **THEN** the original photo is kept and uploads as it is, with a message on failure
