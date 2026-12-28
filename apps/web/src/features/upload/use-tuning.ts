import { MAX_SLIDER_TOLERANCE, type Background, type EditOps } from '@smart-wardrobe/image-processing'
import { useEffect, useState } from 'react'
import type { Tuning } from './BackgroundChoice'
import { useCutoutPreview } from './use-cutout-preview'

/**
 * The tolerance slider and the enclosed-areas checkbox for one photo. While the slider moves a worker session re-cuts and
 * the preview follows; when the value settles (release, pause, checkbox, reset) `apply` runs the normal pipeline so the
 * stored payload always matches what was shown. Returns undefined when there is nothing to tune.
 */
export type CutOps = EditOps

export function useTuning(p: {
  file: File | null
  ops: EditOps
  /** The tolerance of the committed picture and the automatic one (null until a removal was attempted). */
  tolerance: number | null
  auto: number | null
  background: Background | null
  /** Changes whenever the committed picture is replaced; the transient preview is dropped then. */
  pictureKey: string | null
  apply: (patch: Partial<EditOps>) => void
}): Tuning | undefined {
  const { live, move, warm, settle, close } = useCutoutPreview()
  // the dragged value belongs to the picture it was dragged over; a new picture clears it without an effect
  const [dragged, setDragged] = useState<{ key: string | null; value: number } | null>(null)
  const { file, ops, tolerance, auto, background, pictureKey, apply } = p
  const enclosed = ops.enclosed ?? false

  useEffect(() => settle(), [pictureKey, settle])
  // A value that removes the whole photo leaves the background 'unavailable' but must keep the slider, or there is no way back.
  const tunable = background === 'removed' || (background === 'unavailable' && ops.tolerance !== undefined)
  useEffect(() => {
    if (!file || !tunable) close()
  }, [file, tunable, close])

  if (!file || !tunable || tolerance === null || auto === null) return undefined
  const drag = dragged && dragged.key === pictureKey ? dragged.value : null
  const setDrag = (v: number | null) => setDragged(v === null ? null : { key: pictureKey, value: v })
  const shown = drag ?? tolerance
  return {
    tolerance: shown,
    max: MAX_SLIDER_TOLERANCE,
    auto,
    enclosed,
    liveUrl: live.url,
    busy: live.busy,
    onWarm: () => warm(file, ops),
    onMove: (v) => {
      setDrag(v)
      void move(file, ops, { tolerance: v, enclosed })
    },
    onCommit: (v) => {
      if (v === tolerance) {
        settle()
        setDrag(null)
      } else apply({ tolerance: v })
    },
    onEnclosed: (on) => {
      void move(file, ops, { tolerance: shown, enclosed: on })
      apply({ enclosed: on })
    },
    onReset: () => {
      setDrag(auto)
      void move(file, ops, { tolerance: auto, enclosed })
      apply({ tolerance: undefined })
    },
  }
}
