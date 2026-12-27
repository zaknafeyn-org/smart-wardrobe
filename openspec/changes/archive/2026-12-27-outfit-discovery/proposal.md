## Why

Phase 8 needs members to find their outfits again: from a garment to the outfits that use it, from a set of garments to the outfits that contain them, and from an outfit to a copy they can change freely. Garment lists also promised "used/unused" filters and most/least-used sorts since the clothes work. Two earlier Phase 8 requirements need tidying too: one restated an accepted scenario, and one fixed a stale preview as permanent although lifecycle refreshes it.

## What Changes

- `duplicate_outfit`: a retry-safe copy into a new private draft, starting from the publication (else the draft), leaving out archived garments with a count, refused when none remain, within the outfit limit.
- `list_outfits` takes up to ten garments; any selected garment matches by default, `all` requires every one. Published view reads publications, drafts view reads drafts.
- `list_items` gains a used/unused filter and most/least-used sorts counting distinct published outfits only.
- Garment detail shows a published-outfit strip with a count, a "view all outfits" link and, apart, the private drafts that use it. The Outfits screen filters by garment chips and offers duplicate with the omitted-garment warning. The clothes filter sheet and sort list get the usage options.
- Spec cleanup: the byte-identical draft rule moves into **Publication** and its duplicate is removed; the outdated-preview scenario is worded as interim until lifecycle refreshes previews.

## Impact

Baseline requirements referenced: Publication, Discovery, and the Phase 8 requirements for previews. New migration `20270106000000_outfit_discovery.sql` replaces `list_outfits` and `list_items` (old signatures dropped, nothing else calls them) and adds `outfit_ops.omitted`. No new tables, services or quotas.
