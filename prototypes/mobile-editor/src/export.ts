import { LOGICAL, drawSpec, type Composition, type AssetSize } from './serializer'

export interface ExportStats {
  width: number
  height: number
  layers: number
  durationMs: number
  bytes: number
  type: string
  heapMiBBefore: number | null
  heapMiBPeak: number | null
  ok: boolean
  error?: string
}
const heap = () => {
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
  return m ? m.usedJSHeapSize / 1048576 : null
}

/**
 * Sequential compositing: decode ONE full-resolution asset at a time, draw, release.
 * No editor controls/guides are ever part of this path (they live only on the Konva stage).
 */
export async function exportComposition(
  comp: Composition,
  urlOf: (id: string) => string,
  sizeOf: (id: string) => AssetSize,
  opts: { maxSide?: number; type?: 'image/png' | 'image/jpeg'; matte?: string } = {},
): Promise<{ blob: Blob | null; stats: ExportStats }> {
  const maxSide = opts.maxSide ?? 2048
  const type = opts.type ?? 'image/png'
  const k = maxSide / Math.max(LOGICAL.W, LOGICAL.H)
  const w = Math.round(LOGICAL.W * k)
  const h = Math.round(LOGICAL.H * k)
  const t0 = performance.now()
  const before = heap()
  let peak = before
  try {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    if (type === 'image/jpeg' || opts.matte) {
      ctx.fillStyle = opts.matte ?? '#ffffff'
      ctx.fillRect(0, 0, w, h)
    } else if (comp.background) {
      ctx.fillStyle = comp.background
      ctx.fillRect(0, 0, w, h)
    }
    for (const p of [...comp.items].sort((a, b) => a.zIndex - b.zIndex)) {
      const blob = await (await fetch(urlOf(p.clothingId))).blob()
      const bmp = await createImageBitmap(blob)
      const d = drawSpec(p, sizeOf(p.clothingId), w, h)
      ctx.save()
      ctx.translate(d.cx, d.cy)
      ctx.rotate((d.rotationDeg * Math.PI) / 180)
      ctx.scale(d.flipX ? -1 : 1, 1)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bmp, -d.drawW / 2, -d.drawH / 2, d.drawW, d.drawH)
      ctx.restore()
      bmp.close()
      const hp = heap()
      if (hp !== null && (peak === null || hp > peak)) peak = hp
    }
    const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.92))
    canvas.width = canvas.height = 0 // release backing store
    return {
      blob: out,
      stats: { width: w, height: h, layers: comp.items.length, durationMs: performance.now() - t0, bytes: out?.size ?? 0, type, heapMiBBefore: before, heapMiBPeak: peak, ok: !!out },
    }
  } catch (e) {
    return { blob: null, stats: { width: w, height: h, layers: comp.items.length, durationMs: performance.now() - t0, bytes: 0, type, heapMiBBefore: before, heapMiBPeak: peak, ok: false, error: String(e) } }
  }
}

/** Decode an exported blob and report alpha facts used by the acceptance tests. */
export async function inspectAlpha(blob: Blob) {
  const bmp = await createImageBitmap(blob)
  const c = document.createElement('canvas')
  c.width = bmp.width
  c.height = bmp.height
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bmp, 0, 0)
  const { data } = ctx.getImageData(0, 0, c.width, c.height)
  let transparent = 0
  for (let i = 3; i < data.length; i += 4) if (data[i] === 0) transparent++
  const px = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
  const out = { width: c.width, height: c.height, transparentRatio: transparent / (data.length / 4), corner: px(0, 0), center: px(c.width >> 1, c.height >> 1) }
  bmp.close()
  return out
}
