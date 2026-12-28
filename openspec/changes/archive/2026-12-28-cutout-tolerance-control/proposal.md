## Why

Background removal keeps the halo and soft shadow around a garment, because only pixels very close to the wall colour are removed. The result looks like the garment is wrapped in background colour. People need to decide how far from the wall colour the removal reaches, see the effect immediately, and optionally remove enclosed background areas too.

## What Changes

- A slider sets how close a colour must be to the background colour to be removed. Left is the exact colour only; right takes nearby colours, including soft shadows. It starts at the automatic value the app chose and can return to it.
- The preview updates while the slider moves, without waiting for the upload pipeline.
- A checkbox removes every area of the background colour, including areas enclosed by the garment. It is off by default, because it also removes matching colours inside the garment.
- The control is offered everywhere removal is: single upload, each row of a batch review, replacing an item's image, and the ZIP import (archive-wide, with the samples updating live).
- The chosen values are used for the stored image. In the import they are part of the operation, so retries stay duplicate-safe.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `images`: adds the tolerance slider, live preview and the enclosed-areas option to the removal offered in the review. Existing "Background detection", "Automatic background removal with undo" and "Uploading with the background stays possible" are referenced, not restated.
- `transfer`: the import's background switch gains the same slider and option, applied to all rows.

## Impact

`packages/image-processing` (tolerance and enclosed parameters, a long-lived preview session in the worker), `apps/web` upload, review, replace and import features, locale strings (en, uk, fr), tests. No database, storage or function change and no new dependency.
