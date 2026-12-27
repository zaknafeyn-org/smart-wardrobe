## Decisions

- **Frames per ratio** in logical pixels (800x1000, 1000x1000, 1000x800); placements stay fractions of the frame. Switching keeps centers and the drawn size in logical pixels, then scales a box down uniformly only if it would outgrow the new frame.
- **Background.** `null` is transparent. JPEG paints the background when set, otherwise white; PNG paints the background when set and stays transparent when not. The prototype painted the JPEG matte first and then skipped a set background; that order is fixed and tested.
- **Export is a separate path from the stage.** It draws garments from their full-size objects one at a time onto a canvas; guides, selection frames and the checkerboard are Konva-only and unreachable from it. A test exports with guides showing and scans the pixels.
- **Share in two steps.** Export first (async, slow), then a Share button whose click handler calls `navigator.share` synchronously with the prepared file; `NotAllowedError` or missing support falls back to a download. `AbortError` (the member dismissed the sheet) is not an error.
- **Export size** defaults to 2048 px on the long side; the cap follows the iPhone benchmark (30 layers at 2048 px in 564 ms).

## Risks / Trade-offs

Real share sheets and large exports on phones are unverified. A very large custom background is just a color, so no new limits apply.
