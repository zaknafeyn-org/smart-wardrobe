// Pure, renderer-independent composition model (ADR 0007). No Konva types here.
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
export interface Composition {
  schemaVersion: 1
  aspectRatio: '4:5'
  background: string | null
  items: Placement[]
}
export interface AssetSize {
  width: number
  height: number
}
/** Logical canvas for 4:5; normalized values are fractions of these. */
export const LOGICAL = { W: 800, H: 1000 } as const

export const emptyComposition = (): Composition => ({
  schemaVersion: 1,
  aspectRatio: '4:5',
  background: null,
  items: [],
})

export function validate(c: Composition): string[] {
  const errors: string[] = []
  if (c.schemaVersion !== 1) errors.push('schemaVersion')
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

// ---- viewport -------------------------------------------------------------
export interface View {
  /** Frame top-left on screen and uniform scale logical->CSS px. */
  x: number
  y: number
  scale: number
}
/** Fit the logical frame inside a viewport with padding, then apply zoom/pan. */
export function fitView(vw: number, vh: number, pad = 12, zoom = 1, panX = 0, panY = 0): View {
  const s = Math.min((vw - 2 * pad) / LOGICAL.W, (vh - 2 * pad) / LOGICAL.H) * zoom
  return {
    x: (vw - LOGICAL.W * s) / 2 + panX,
    y: (vh - LOGICAL.H * s) / 2 + panY,
    scale: s,
  }
}
export const toScreen = (v: View, lx: number, ly: number) => ({
  x: v.x + lx * v.scale,
  y: v.y + ly * v.scale,
})
export const toLogical = (v: View, sx: number, sy: number) => ({
  x: (sx - v.x) / v.scale,
  y: (sy - v.y) / v.scale,
})
/** Projected screen center of a placement (logical center via view). */
export const projectCenter = (p: Placement, v: View) =>
  toScreen(v, p.centerX * LOGICAL.W, p.centerY * LOGICAL.H)

// ---- gestures (pure) --------------------------------------------------------
export interface Pt {
  x: number
  y: number
}
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y)
const ang = (a: Pt, b: Pt) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** One-finger drag: logical-space delta applied to the starting placement. */
export function dragPlacement(start: Placement, from: Pt, to: Pt): Placement {
  return {
    ...start,
    centerX: clamp01(start.centerX + (to.x - from.x) / LOGICAL.W),
    centerY: clamp01(start.centerY + (to.y - from.y) / LOGICAL.H),
  }
}
/**
 * Two-finger transform in logical coordinates: proportional scale, rotation about the
 * finger midpoint, translation. Min/max scale keeps results recoverable.
 */
export function pinchPlacement(start: Placement, a0: Pt, b0: Pt, a1: Pt, b1: Pt): Placement {
  const s = Math.min(4, Math.max(0.1, dist(a1, b1) / Math.max(dist(a0, b0), 1e-6)))
  const dTheta = ang(a1, b1) - ang(a0, b0)
  const m0 = mid(a0, b0)
  const m1 = mid(a1, b1)
  const c0 = { x: start.centerX * LOGICAL.W, y: start.centerY * LOGICAL.H }
  const r = (dTheta * Math.PI) / 180
  const vx = c0.x - m0.x
  const vy = c0.y - m0.y
  const cx = m1.x + s * (vx * Math.cos(r) - vy * Math.sin(r))
  const cy = m1.y + s * (vx * Math.sin(r) + vy * Math.cos(r))
  const width = Math.min(1.5, start.width * s)
  const height = Math.min(1.5, start.height * s)
  return {
    ...start,
    centerX: clamp01(cx / LOGICAL.W),
    centerY: clamp01(cy / LOGICAL.H),
    width,
    height,
    rotation: normalizeDeg(start.rotation + dTheta),
  }
}
export const normalizeDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180

// ---- history ---------------------------------------------------------------
/** One entry per gesture; cancel never touches the stack. */
export class History {
  private past: Composition[] = []
  private future: Composition[] = []
  constructor(
    public present: Composition,
    private limit = 100,
  ) {}
  commit(next: Composition) {
    this.past.push(this.present)
    if (this.past.length > this.limit) this.past.shift()
    this.present = next
    this.future = []
  }
  undo() {
    const p = this.past.pop()
    if (p) {
      this.future.push(this.present)
      this.present = p
    }
    return this.present
  }
  redo() {
    const n = this.future.pop()
    if (n) {
      this.past.push(this.present)
      this.present = n
    }
    return this.present
  }
  get depth() {
    return this.past.length
  }
}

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
