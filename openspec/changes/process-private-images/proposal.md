## Why

Garments need private, optimized images and server-enforced capacity before browsing and editing (phase 6). Quota, reservations and storage have no shared transaction, so ordering and recovery must be designed and tested first.

## What Changes

- A WASM WebP pipeline in a new `packages/image-processing` (orientation, rotate, flip, transparent trim, alpha detection, main and thumbnail encode, source hash). Safari's canvas silently encodes PNG for `image/webp` (verified in WebKit), so a canvas encoder cannot be relied on.
- A private storage bucket, a global capacity singleton, `image_assets` and `reservations`, and service-only reserve, finalize, claim and release functions.
- An authenticated Edge Function `upload-image`: verifies the actual WebP bytes, reserves, writes immutable keys, verifies the stored objects, commits item and counters together.
- A scheduled-cleanup function that deletes staged objects of expired reservations through the Storage API before releasing capacity.
- A single-item upload screen with an opaque-image warning, recoverable errors, source-duplicate hint and rotate, flip and trim.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `capacity` — adds the stable error contract and the abandoned-reservation recovery requirement. Existing Reservations requirement is implemented, not altered. The Reduced limits requirement is implemented only for blocking growth after a quota reduction; its smaller-replacement scenario has no code path until image replacement exists in phase 6.
- `images` — adds the private-delivery and server-verification requirements. Existing Processing and Review requirements are implemented for a single file; multi-file review and a crop rectangle UI are deferred.

## Impact

One migration, a Deno function pair, a new package, upload route and locale strings, regenerated types, pgTAP, crash-matrix, integration and e2e tests (Chromium and WebKit). No paid service. Scheduling cleanup on the hosted project is a deploy step and is documented, not configured.
