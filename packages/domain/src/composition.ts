// Pure, renderer-independent composition model (ADR 0007). No framework or Konva imports.
export const MAX_LAYERS = 30

export interface Placement {
  clothingId: string
  centerX: number
  centerY: number
  width: number
  height: number
  rotation: number // clockwise degrees about center
  flipX: boolean
  zIndex: number
}
export const RATIOS = ['4:5', '1:1', '5:4'] as const
export type Ratio = (typeof RATIOS)[number]
export interface Composition {
  schemaVersion: 1
  aspectRatio: Ratio
  /** `#RRGGBB`, or null for a transparent canvas. Independent of the app theme. */
  background: string | null
  items: Placement[]
}
export interface AssetSize {
  width: number
  height: number
}
export interface Frame {
  W: number
  H: number
}
/** Logical canvas of the default portrait ratio; normalized values are fractions of the frame. */
export const LOGICAL: Frame = { W: 800, H: 1000 }
const FRAMES: Record<Ratio, Frame> = {
  '4:5': LOGICAL,
  '1:1': { W: 1000, H: 1000 },
  '5:4': { W: 1000, H: 800 },
}
export const frameFor = (r: Ratio): Frame => FRAMES[r]
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

export const emptyComposition = (): Composition => ({
  schemaVersion: 1,
  aspectRatio: '4:5',
  background: '#ffffff',
  items: [],
})

export const setBackground = (c: Composition, background: string | null): Composition =>
  background === null || HEX_COLOR.test(background) ? { ...c, background } : c

/**
 * Switch the frame ratio. Centers (fractions of the frame) and the drawn size in logical pixels are kept, so nothing
 * stretches; a box that would then outgrow the new frame is scaled down uniformly to fit it.
 */
export function setRatio(c: Composition, ratio: Ratio): Composition {
  if (c.aspectRatio === ratio) return c
  const from = frameFor(c.aspectRatio)
  const to = frameFor(ratio)
  return {
    ...c,
    aspectRatio: ratio,
    items: c.items.map((p) => {
      const bw = (p.width * from.W) / to.W
      const bh = (p.height * from.H) / to.H
      const k = Math.min(1, 1 / Math.max(bw, bh))
      return { ...p, width: bw * k, height: bh * k }
    }),
  }
}

export function validate(c: Composition): string[] {
  const errors: string[] = []
  if (c.schemaVersion !== 1) errors.push('schemaVersion')
  if (!RATIOS.includes(c.aspectRatio)) errors.push('aspectRatio')
  if (c.background !== null && !HEX_COLOR.test(c.background)) errors.push('background')
  if (c.items.length > MAX_LAYERS) errors.push('too-many-layers')
  const ids = new Set<string>()
  const sorted = [...c.items].sort((a, b) => a.zIndex - b.zIndex)
  sorted.forEach((p, i) => {
    if (ids.has(p.clothingId)) errors.push(`duplicate:${p.clothingId}`)
    ids.add(p.clothingId)
    if (p.zIndex !== i) errors.push(`zIndex-gap:${p.clothingId}`)
    for (const k of ['centerX', 'centerY', 'width', 'height', 'rotation'] as const) {
      if (!Number.isFinite(p[k])) errors.push(`non-finite:${k}:${p.clothingId}`)
    }
    if (!(p.width > 0) || !(p.height > 0)) errors.push(`non-positive-size:${p.clothingId}`)
    if (p.centerX < 0 || p.centerX > 1 || p.centerY < 0 || p.centerY > 1) {
      errors.push(`not-visible:${p.clothingId}`)
    }
  })
  return errors
}

export const serialize = (c: Composition): string => {
  const errors = validate(c)
  if (errors.length) throw new Error(`invalid composition: ${errors.join(',')}`)
  const items = [...c.items].sort((a, b) => a.zIndex - b.zIndex)
  // Explicit key order => byte-stable output.
  return JSON.stringify({
    schemaVersion: c.schemaVersion,
    aspectRatio: c.aspectRatio,
    background: c.background,
    items: items.map((p) => ({
      clothingId: p.clothingId,
      centerX: p.centerX,
      centerY: p.centerY,
      width: p.width,
      height: p.height,
      rotation: p.rotation,
      flipX: p.flipX,
      zIndex: p.zIndex,
    })),
  })
}
export const deserialize = (s: string): Composition => {
  const c = JSON.parse(s) as Composition
  const errors = validate(c)
  if (errors.length) throw new Error(`invalid composition: ${errors.join(',')}`)
  return c
}

/** Renderer-independent draw spec for one placement in a frame of fw x fh pixels. */
export interface DrawSpec {
  cx: number
  cy: number
  drawW: number
  drawH: number
  rotationDeg: number
  flipX: boolean
}
/** Image w×h contained in the placement box (scale min(bw/w,bh/h)), centered. */
export function drawSpec(p: Placement, asset: AssetSize, fw: number, fh: number): DrawSpec {
  const bw = p.width * fw
  const bh = p.height * fh
  const k = Math.min(bw / asset.width, bh / asset.height)
  return {
    cx: p.centerX * fw,
    cy: p.centerY * fh,
    drawW: asset.width * k,
    drawH: asset.height * k,
    rotationDeg: p.rotation,
    flipX: p.flipX,
  }
}

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

export function addLayer(c: Composition, clothingId: string, p: Partial<Placement> = {}): Composition {
  if (c.items.some((i) => i.clothingId === clothingId)) return c // duplicate picks are no-ops
  if (c.items.length >= MAX_LAYERS) return c
  return {
    ...c,
    items: [
      ...c.items,
      {
        clothingId,
        centerX: 0.5,
        centerY: 0.5,
        width: 0.4,
        height: 0.3,
        rotation: 0,
        flipX: false,
        ...p,
        zIndex: c.items.length,
      },
    ],
  }
}
