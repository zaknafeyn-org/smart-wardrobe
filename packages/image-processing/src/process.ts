import { encodeVariants, LIMITS, type Encoded } from './encode'
import {
  crop,
  flipHorizontal,
  hasTransparency,
  rotateQuarter,
  trimTransparent,
  type Rect,
  type Rgba,
} from './pixels'

export type EditOps = { turns: number; flip: boolean; trim: boolean; crop?: Rect | null }
export const NO_OPS: EditOps = { turns: 0, flip: false, trim: false, crop: null }

export type ProcessError = 'too_large' | 'undecodable' | 'empty_image' | 'too_complex'
export class ImageError extends Error {
  constructor(readonly code: ProcessError) {
    super(code)
  }
}

/** Order: crop, quarter turns, flip, trim. The source is decoded already upright (EXIF applied by the decoder). */
export function applyOps(img: Rgba, ops: EditOps): Rgba {
  let cur = img
  if (ops.crop) cur = crop(cur, ops.crop)
  cur = rotateQuarter(cur, ops.turns)
  if (ops.flip) cur = flipHorizontal(cur)
  if (ops.trim) cur = trimTransparent(cur)
  return cur
}

/** `hasAlpha` describes what is stored; `sourceOpaque` describes the chosen file (drives the opaque-photo warning). */
export type Prepared = {
  main: Encoded
  thumb: Encoded
  hasAlpha: boolean
  sourceOpaque: boolean
  sourceHash: string
}

export const sha256Hex = async (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')

/** Pure from decoded pixels to upload payloads. The original file is hashed for duplicate hints and then discarded. */
export async function prepareFromPixels(img: Rgba, ops: EditOps, sourceHash: string): Promise<Prepared> {
  const edited = applyOps(img, ops)
  if (edited.width < 1 || edited.height < 1) throw new ImageError('empty_image')
  try {
    return {
      ...(await encodeVariants(edited)),
      hasAlpha: hasTransparency(edited),
      sourceOpaque: !hasTransparency(img),
      sourceHash,
    }
  } catch {
    throw new ImageError('too_complex')
  }
}

export { LIMITS }
