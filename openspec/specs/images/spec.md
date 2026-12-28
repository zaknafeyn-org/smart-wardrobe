# images Specification

## Purpose

Prepare optimized assets and detect exact duplicates for Smart Wardrobe across mobile and desktop sessions.

## Requirements

### Requirement: Processing

The client SHALL accept PNG, WebP and JPEG, normalize orientation, offer crop, quarter turns, horizontal flip and transparent trimming, and store optimized WebP plus thumbnail only.

#### Scenario: An opaque jpeg is selected

- **WHEN** an opaque JPEG is selected
- **THEN** a nonblocking warning appears before upload

#### Scenario: A transparent png is processed

- **WHEN** a transparent PNG is processed
- **THEN** alpha survives optimization and the original file is never persisted remotely

### Requirement: Review

The app SHALL support one image per garment, multiple file selection, individual overrides and owner-scoped exact duplicate suggestions.

#### Scenario: Three files share a category and one matches an existing source hash

- **WHEN** three files share a category and one matches an existing source hash
- **THEN** the review allows skipping that file and editing the other rows independently

#### Scenario: The source exceeds 20 mib or cannot be decoded

- **WHEN** the source exceeds 20 MiB or cannot be decoded
- **THEN** the row shows a recoverable error without consuming capacity

### Requirement: Server verification

The upload handler SHALL accept only the authenticated owner's WebP image and thumbnail, verify actual signature, byte count, dimensions and alpha, and reject excessive input before expensive processing.

#### Scenario: A non-WebP body is sent

- **WHEN** a client sends a PNG or truncated body as the optimized image
- **THEN** the request is rejected before any reservation or storage write

### Requirement: Private delivery

Stored images SHALL live in a private bucket with no client write access and SHALL be readable only by their active owner.

#### Scenario: Another member requests an object

- **WHEN** a different member requests an object under another owner's prefix
- **THEN** access is denied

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

### Requirement: Background detection
The client SHALL decide, for each chosen image, whether its background is already transparent, and SHALL treat an image with a mostly transparent border as already transparent.

#### Scenario: A transparent png is chosen
- **WHEN** an image whose background is already transparent is chosen
- **THEN** no removal is offered and the image is processed as before

#### Scenario: A photo with a solid background is chosen
- **WHEN** an opaque image is chosen
- **THEN** the row reports that the image has a background and offers its removal

### Requirement: Automatic background removal with undo
When an image has a background, the review SHALL remove a near-uniform background on the device, show the result beside the original, and let the person undo the removal for that row. The original SHALL never leave the device, and the stored image SHALL be the removed version only while the removal is kept.

#### Scenario: A white-background photo is added
- **WHEN** a photo on a plain light background is added to the review
- **THEN** the row shows the garment without its background next to the original and a control to undo

#### Scenario: A person undoes the removal
- **WHEN** a person undoes the removal on a row
- **THEN** that row uploads the original pixels with their background and the other rows keep their own choice

#### Scenario: A garment is added to an outfit
- **WHEN** a garment saved with its background removed is added to an outfit
- **THEN** it is drawn without a background and does not hide the layers below it

### Requirement: Uploading with the background stays possible
The app SHALL NOT require background removal, and SHALL upload an image with its background when the person declines, undoes the removal or when removal is unavailable for it.

#### Scenario: The background cannot be separated
- **WHEN** an image has a busy or non-uniform background
- **THEN** the image is left unchanged, the row says the background could not be removed, and upload still works

#### Scenario: Replacing an item's image
- **WHEN** a person chooses a replacement image with a background
- **THEN** the same offer, preview and undo are shown before the item's image is replaced

### Requirement: Background tolerance control
When a background has been removed, the review SHALL offer a slider for how close a colour must be to the background colour to be removed, from the exact colour to nearby colours including soft shadows, SHALL start it at the automatically chosen value, and SHALL let the person return to that value. The preview SHALL follow the slider while it moves, and the stored image SHALL use the final value.

#### Scenario: A halo remains around a garment
- **WHEN** a person moves the slider toward nearby colours
- **THEN** the preview shows more of the halo and shadow removed while the slider moves

#### Scenario: The slider returns to the automatic value
- **WHEN** a person chooses to return to the automatic value
- **THEN** the preview and the stored image use the value the app first chose

#### Scenario: Each row of a batch keeps its own value
- **WHEN** a person adjusts one row of a batch
- **THEN** the other rows keep their own values

### Requirement: Enclosed background areas
The review SHALL offer, off by default, to remove every area of the background colour including areas enclosed by the garment, and SHALL show its effect in the preview before it is stored.

#### Scenario: A hole in the garment shows the wall
- **WHEN** a person turns the option on for a garment with a closed area of the background colour
- **THEN** that area becomes transparent in the preview and in the stored image

#### Scenario: The option is off
- **WHEN** the option is off
- **THEN** areas of the background colour enclosed by the garment are kept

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
