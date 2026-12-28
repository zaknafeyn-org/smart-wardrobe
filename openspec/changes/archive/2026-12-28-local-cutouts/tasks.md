## 1. Evaluation

- [x] 1.1 Evaluate U²-Netp, U²-Net and ISNet on the owner's sample photos off-repo (licence, size, speed, agreement with the plain-wall cut) and record only aggregate numbers in `docs/LOCAL_CUTOUTS.md` and `docs/PROGRESS.md`.

## 2. Isolated package

- [x] 2.1 `packages/local-cutout`: model constants with the pinned digest, tensor conversion, digest-verifying worker with a single-thread runtime, terminate-to-cancel client, unit tests.
- [x] 2.2 Lint boundaries so only the upload hook can import the package and the package imports no other workspace code; boundary tests.

## 3. Pipeline and UI

- [x] 3.1 Image-processing: model input in a worker, `EditOps.mask` applied before crop, turns and flip, refusal of all-or-nothing masks; unit tests.
- [x] 3.2 Runtime flag, `use-smart-cutout` hook, offer, working state with Cancel, failure messages, strings (en, uk, fr).

## 4. Isolation and verification

- [x] 4.1 Exclude experiment files from the service-worker precache; named bundle budget and a precache assertion in the bundle check.
- [x] 4.2 Model fetch script with pinned digest, git-ignored output and a CI step.
- [x] 4.3 End to end in Chromium and the built `pwa` project: flag off requests and caches nothing; flag on runs, previews, undoes and uploads, with no cross-origin or body-carrying request; cancel and failure keep the original; measure bytes on the wire.
- [ ] 4.4 Physical-device check of download, speed and memory on the owner's phone (pending, not performed).
- [x] 4.5 Record results and the recommendation; validate specs; archive after verification.
