## Decisions

- **Sequential everything.** Files are decoded and encoded one at a time (bounded memory; the batch is capped at 60 files) and uploaded one at a time (well under the concurrency limit of 3).
- **Pure queue module.** Row states, duplicate marking (existing hash counts plus earlier rows of the batch), the next row to upload, the pause schedule (15 s, 30 s, 60 s) and the summary are pure functions with unit tests; the hook only orchestrates.
- **Rate limit.** A `rate_limited` answer sets the row to `paused` and retries with the same operation key after the pause, at most five times, then the row fails and can be retried by hand. Replays of a committed key return the same item, so a retry after a lost response cannot duplicate.
- **Other failures** are per row with a stable reason; limit errors (`item_limit`, `byte_limit`, `global_limit`) stop the run because the rest would fail the same way, and the remaining rows stay ready.
- **Suggestions.** `suggest_for_category(category, limit)` returns the owner's most used tag ids and brands for active items of that category. Chosen tags and brand are written right after creation with `update_item(id, 1, ...)`; if that second step fails the item exists and the row says metadata was not saved.
- **Duplicate default.** Exact duplicates are flagged, not skipped; Skip is one tap.

## Risks / Trade-offs

Tags and brand are a second request after creation, so a crash in between leaves an item without them. A batch is decoded in memory only for the screen's lifetime; leaving the screen discards unfinished rows.
