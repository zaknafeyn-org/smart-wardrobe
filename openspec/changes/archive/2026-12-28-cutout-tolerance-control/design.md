## Context

Removal is a flood fill from the image border over pixels within a tolerance of the wall colour, with a soft ring, run in the image worker on a copy at the stored size (see the earlier `remove-garment-backgrounds` change). The tolerance is chosen automatically from the border noise (6 to 24 per channel) and is not user-visible. Every call spawns a worker, decodes the file, hashes it, cuts and encodes two WebPs, which is too slow to follow a slider.

## Goals / Non-Goals

**Goals**
- A tolerance slider and an enclosed-areas option on all four places removal is offered, with live preview.
- Final images and operation keys use the chosen values.

**Non-Goals**
- Manual brush, magic wand or per-region edits.
- Changing detection or the automatic default.

## Decisions

1. **Parameters.** Removal takes `tolerance` (0 to 80 per channel; omitted means automatic) and `enclosed` (boolean). 0 removes only the exact colour. The pipeline reports the tolerance it used so the slider can start there and mark it as automatic.
2. **Enclosed areas.** With `enclosed` on, every pixel within tolerance of the wall colour becomes background, connected to the border or not; the soft ring still applies at every cut edge. Off by default because it also removes matching colours inside the garment (white buttons, stripes).
3. **Preview session.** A long-lived worker session decodes the file once, applies crop, turn and flip, keeps the copy at the stored size, and answers `cut(tolerance, enclosed)` with a small WebP preview (at most 512 px) and the outcome. Calls are sequential in the worker; the client drops answers to superseded calls so the newest slider position wins. No full encode, no hashing, no decode per tick.
4. **Commit.** While the slider moves only the preview changes. When it is released, or the checkbox toggles, the normal pipeline runs with the final values and replaces the prepared payload. The upload always uses that prepared payload, never the preview.
5. **Surfaces.** One shared control (slider, reset, checkbox, preview). Upload and replace hold one session. A batch holds a session only for the row whose "Adjust" panel is open, closed when the panel closes or the row is removed. The import holds up to three sample sessions and applies one value to all rows.
6. **Operation key.** The import key keeps its current form for automatic and not-enclosed, and appends the tolerance and enclosed flag otherwise, so a changed choice is a new operation and a retry with the same choice replays the same one.
7. **Memory.** One kept copy at the stored size (at most 1536 px, about 9 MB RGBA) per open session; sessions are closed when their panel, screen or review closes.

## Risks / Trade-offs

- Higher tolerance can eat pale garment colours connected to the wall; the live preview and reset are the guard. With enclosed on, matching colours inside the garment go too.
- Three import samples can be unrepresentative of the archive for a given slider value; the per-row results remain the source of truth.
- A worker per open session; closed deterministically, but a crash would leave a worker until the page unloads.

## Open Questions

None.
