## ADDED Requirements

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
