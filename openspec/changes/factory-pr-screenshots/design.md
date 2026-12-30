# Design

## Context

Acceptance checks run agent-written code in a sandbox with no network and no Supabase. GitHub has no API for attaching images to a description. The repository is public and `factory/**` branches do not start host builds.

## Goals / Non-Goals

**Goals:** the reader sees what changed without running anything, and can name a screen in feedback.

**Non-Goals:** visual approval, screens or steps chosen by a model, real or local Supabase data, other browsers, updating pictures after later commits.

## Decisions

- **A fixed list of screens with synthetic data.** The capture script answers the app's service requests itself. No model picks what to show, so a run cannot leave out an awkward result.
- **Before and after are both rendered** from fresh checkouts of the base and the reviewed commit, and only screens that differ are shown. Screens that can no longer be rendered after the change are named, because that may be a regression.
- **Small color differences are ignored.** Identical builds differ by up to 2 of 255 per channel between runs; a pixel counts from a difference of more than 8.
- **Output is untrusted.** Agent-written code runs next to the capture. The coordinator opens only the expected names, refuses links and special files, decodes each picture within fixed limits and publishes only what it encoded again itself.
- **A separate orphan branch** holds the pictures and `vercel.json`, which keeps host builds off. Links use the commit SHA. Pictures in the change itself would be merged; release assets would need a release permission the broker deliberately lacks.
- **At most six pairs of pictures**, the ones with the largest changed area; the rest are counted.

## Risks / Trade-offs

- A change that needs other data, steps, a browser or a language is not visible → the section says what was compared, and says so when nothing differs.
- The synthetic service can fall behind the app → affected screens drop out on both sides and lower the stated count; the list is maintained with the factory.
- Branches accumulate → the maintainer deletes them when the pictures are no longer needed; deleting one breaks the pictures in that draft.
- A new commit on the draft does not refresh the pictures → the section names the commit it shows.
