import { drawSpec, frameFor, type Composition, type Frame } from '@smart-wardrobe/domain'

export type ExportType = 'image/png' | 'image/jpeg'
export const EXPORT_MAX_SIDE = 2048

/**
 * What the canvas is painted with before any garment. The background wins when there is one; a JPEG has no alpha, so a
 * transparent composition gets a white matte there; a transparent PNG stays transparent.
 */
export const backdropFor = (type: ExportType, background: string | null): string | null =>
  background ?? (type === 'image/jpeg' ? '#ffffff' : null)

/** Pixel size of an export: the frame scaled so its long side is `maxSide`. */
export function exportSize(frame: Frame, maxSide = EXPORT_MAX_SIDE): { w: number; h: number; k: number } {
  const k = maxSide / Math.max(frame.W, frame.H)
  return { w: Math.round(frame.W * k), h: Math.round(frame.H * k), k }
}
export const extensionFor = (type: ExportType) => (type === 'image/png' ? 'png' : 'jpg')

/** Paints the composition onto `canvas` from full-size garments, one decoded at a time and released straight away (bounded memory). */
async function paint(
  canvas: HTMLCanvasElement,
  comp: Composition,
  decode: (id: string) => Promise<ImageBitmap>,
  fill: string | null,
) {
  const { width: w, height: h } = canvas
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  if (fill) {
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, w, h)
  }
  for (const p of [...comp.items].sort((a, b) => a.zIndex - b.zIndex)) {
    const bmp = await decode(p.clothingId)
    try {
      const d = drawSpec(p, { width: bmp.width, height: bmp.height }, w, h)
      ctx.save()
      ctx.translate(d.cx, d.cy)
      ctx.rotate((d.rotationDeg * Math.PI) / 180)
      ctx.scale(d.flipX ? -1 : 1, 1)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bmp, -d.drawW / 2, -d.drawH / 2, d.drawW, d.drawH)
      ctx.restore()
    } finally {
      bmp.close()
    }
  }
  return ctx
}

/**
 * Draws the composition from full-size garments. Editor chrome (guides, selection frame, checkerboard) lives only on the
 * Konva stage and cannot reach this path.
 */
export async function exportComposition(
  comp: Composition,
  decode: (id: string) => Promise<ImageBitmap>,
  opts: { type?: ExportType; maxSide?: number } = {},
): Promise<Blob> {
  const type = opts.type ?? 'image/png'
  const { w, h } = exportSize(frameFor(comp.aspectRatio), opts.maxSide)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  try {
    await paint(canvas, comp, decode, backdropFor(type, comp.background))
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.92))
    if (!blob) throw new Error('export failed')
    return blob
  } finally {
    canvas.width = canvas.height = 0 // release the backing store
  }
}

/** The pixels of the composition at a preview size (a transparent background stays transparent), for the WebP encoder. */
export async function renderPixels(
  comp: Composition,
  decode: (id: string) => Promise<ImageBitmap>,
  maxSide: number,
): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  const { w, h } = exportSize(frameFor(comp.aspectRatio), maxSide)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  try {
    const ctx = await paint(canvas, comp, decode, comp.background)
    const d = ctx.getImageData(0, 0, w, h)
    return { width: d.width, height: d.height, data: d.data }
  } finally {
    canvas.width = canvas.height = 0
  }
}
