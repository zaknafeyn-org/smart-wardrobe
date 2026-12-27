import { LOGICAL, clamp01, type Composition, type Frame, type Placement } from '@smart-wardrobe/domain'

// ---- viewport -------------------------------------------------------------
export interface View {
  /** Frame top-left on screen and uniform scale logical->CSS px. */
  x: number
  y: number
  scale: number
}
/** Fit the logical frame inside a viewport with padding, then apply zoom/pan. */
export function fitView(
  vw: number,
  vh: number,
  pad = 12,
  zoom = 1,
  panX = 0,
  panY = 0,
  frame: Frame = LOGICAL,
): View {
  const s = Math.min((vw - 2 * pad) / frame.W, (vh - 2 * pad) / frame.H) * zoom
  return {
    x: (vw - frame.W * s) / 2 + panX,
    y: (vh - frame.H * s) / 2 + panY,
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
export const projectCenter = (p: Placement, v: View, frame: Frame = LOGICAL) =>
  toScreen(v, p.centerX * frame.W, p.centerY * frame.H)

// ---- gestures (pure) --------------------------------------------------------
export interface Pt {
  x: number
  y: number
}
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y)
const ang = (a: Pt, b: Pt) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI

/** One-finger drag: logical-space delta applied to the starting placement. */
export function dragPlacement(start: Placement, from: Pt, to: Pt, frame: Frame = LOGICAL): Placement {
  return {
    ...start,
    centerX: clamp01(start.centerX + (to.x - from.x) / frame.W),
    centerY: clamp01(start.centerY + (to.y - from.y) / frame.H),
  }
}
/**
 * Two-finger transform in logical coordinates: proportional scale, rotation about the
 * finger midpoint, translation. Min/max scale keeps results recoverable.
 */
export function pinchPlacement(
  start: Placement,
  a0: Pt,
  b0: Pt,
  a1: Pt,
  b1: Pt,
  frame: Frame = LOGICAL,
): Placement {
  const s = Math.min(4, Math.max(0.1, dist(a1, b1) / Math.max(dist(a0, b0), 1e-6)))
  const dTheta = ang(a1, b1) - ang(a0, b0)
  const m0 = mid(a0, b0)
  const m1 = mid(a1, b1)
  const c0 = { x: start.centerX * frame.W, y: start.centerY * frame.H }
  const r = (dTheta * Math.PI) / 180
  const vx = c0.x - m0.x
  const vy = c0.y - m0.y
  const cx = m1.x + s * (vx * Math.cos(r) - vy * Math.sin(r))
  const cy = m1.y + s * (vx * Math.sin(r) + vy * Math.cos(r))
  const width = Math.min(1.5, start.width * s)
  const height = Math.min(1.5, start.height * s)
  return {
    ...start,
    centerX: clamp01(cx / frame.W),
    centerY: clamp01(cy / frame.H),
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
  /** Start over from `c`, e.g. after loading another version: nothing from before can be undone into it. */
  reset(c: Composition) {
    this.past = []
    this.future = []
    this.present = c
  }
  get depth() {
    return this.past.length
  }
  get redoDepth() {
    return this.future.length
  }
}
