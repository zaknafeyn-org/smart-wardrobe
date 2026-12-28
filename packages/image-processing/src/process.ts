import { autoTolerance, cutBackground, hasTransparentBackground, type Background } from './background'
import { applyMask, type Mask } from './mask'
import { encodeVariants, encodeWebp, LIMITS, type Encoded } from './encode'
import {
  crop,
  fitWithin,
  flipHorizontal,
  hasTransparency,
  rotateQuarter,
  trimTransparent,
  type Rect,
  type Rgba,
} from './pixels'

export type EditOps = {
  turns: number
  flip: boolean
  trim: boolean
  crop?: Rect | null
  /** Ask for the background to be removed when the image has one. Off by default; the upload screens turn it on. */
  cutout?: boolean
  /** How far from the wall colour is still removed (0 exact .. 80); omitted means automatic. */
  tolerance?: number
  /** Also remove background-coloured areas enclosed by the garment. */
  enclosed?: boolean
  /** A segmentation mask from the experimental on-device model, used instead of the colour method. */
  mask?: Mask
}
export const NO_OPS: EditOps = { turns: 0, flip: false, trim: false, crop: null }

export type ProcessError = 'too_large' | 'undecodable' | 'empty_image' | 'too_complex'
export class ImageError extends Error {
  constructor(readonly code: ProcessError) {
    super(code)
  }
}

/** Order: crop, quarter turns, flip, trim. The source is decoded already upright (EXIF applied by the decoder). */
export function applyOps(img: Rgba, ops: EditOps): Rgba {
  return applyOpsDetailed(img, ops).image
}

/** Order: crop, quarter turns, flip, background removal, trim. `background` says what happened to the background. */
export function applyOpsDetailed(
  img: Rgba,
  ops: EditOps,
): {
  image: Rgba
  background: Background
  before: Rgba | null
  tolerance: number | null
  auto: number | null
} {
  const shape = (x: Rgba): Rgba => {
    let c = x
    if (ops.crop) c = crop(c, ops.crop)
    c = rotateQuarter(c, ops.turns)
    return ops.flip ? flipHorizontal(c) : c
  }
  let cur = shape(img)
  let background: Background = hasTransparentBackground(cur) ? 'transparent' : 'present'
  let before: Rgba | null = null
  let tolerance: number | null = null
  let auto: number | null = null
  if (ops.mask && background === 'present') {
    // The mask covers the whole decoded picture, so it is applied before the crop, turns and flip carry it along.
    const masked = applyMask(img, ops.mask)
    if (masked.removed >= 0.01 && masked.removed <= 0.99) {
      before = fitWithin(cur, LIMITS.mainSide)
      cur = shape(masked.image)
      background = 'removed'
    } else background = 'unavailable'
  } else if (ops.cutout && background === 'present') {
    // Work on the copy that will be stored anyway: bounded memory, and the cut matches what is uploaded.
    const work = fitWithin(cur, LIMITS.mainSide)
    const cut = cutBackground(work, { tolerance: ops.tolerance, enclosed: ops.enclosed })
    auto = autoTolerance(work)
    tolerance = cut.tolerance
    if (cut.image) {
      before = work
      cur = cut.image
      background = 'removed'
    } else background = 'unavailable'
  }
  if (ops.trim) cur = trimTransparent(cur)
  return { image: cur, background, before, tolerance, auto }
}

/** `hasAlpha` describes what is stored; `sourceOpaque` describes the chosen file (drives the opaque-photo warning). */
export type Prepared = {
  main: Encoded
  thumb: Encoded
  hasAlpha: boolean
  sourceOpaque: boolean
  /** `transparent`: nothing to remove; `removed`: cut out; `unavailable`: could not be separated; `present`: kept as is. */
  background: Background
  /** A small WebP of the image before the removal (null unless the background was removed), for the before/after view. */
  originalPreview: Uint8Array | null
  /** The tolerance used and the automatic one, when a removal was attempted (for the slider). */
  tolerance: number | null
  autoTolerance: number | null
  sourceHash: string
}

export const sha256Hex = async (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')

/** Pure from decoded pixels to upload payloads. The original file is hashed for duplicate hints and then discarded. */
export async function prepareFromPixels(img: Rgba, ops: EditOps, sourceHash: string): Promise<Prepared> {
  const { image: edited, background, before, tolerance, auto } = applyOpsDetailed(img, ops)
  if (edited.width < 1 || edited.height < 1) throw new ImageError('empty_image')
  try {
    return {
      ...(await encodeVariants(edited)),
      hasAlpha: hasTransparency(edited),
      sourceOpaque: !hasTransparency(img),
      background,
      originalPreview: before ? await encodeWebp(fitWithin(before, LIMITS.thumbSide), 70) : null,
      tolerance,
      autoTolerance: auto,
      sourceHash,
    }
  } catch {
    throw new ImageError('too_complex')
  }
}

export { LIMITS }
