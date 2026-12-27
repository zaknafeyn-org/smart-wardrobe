import type { Frame } from '@smart-wardrobe/domain'
import { fitView, type Pt, type View } from './editor-math'

/** Zoom and pan of the whole canvas, on top of the fitted view. Zoom 1 shows the entire frame. */
export interface ViewState {
  zoom: number
  panX: number
  panY: number
}
export const FLAT: ViewState = { zoom: 1, panX: 0, panY: 0 }
export const MIN_ZOOM = 1
export const MAX_ZOOM = 6

export const viewOf = (vw: number, vh: number, st: ViewState, frame: Frame, pad = 12): View =>
  fitView(vw, vh, pad, st.zoom, st.panX, st.panY, frame)

/** Pan limit: an axis can only be panned while the frame is larger than the viewport, and no further than showing its edge. */
function clampPan(vw: number, vh: number, st: ViewState, frame: Frame, pad: number): ViewState {
  const base = fitView(vw, vh, pad, st.zoom, 0, 0, frame)
  const fw = frame.W * base.scale
  const fh = frame.H * base.scale
  const lim = (view: number, size: number) => (size > view ? (size - view) / 2 + pad : 0)
  const mx = lim(vw, fw)
  const my = lim(vh, fh)
  return {
    zoom: st.zoom,
    panX: Math.max(-mx, Math.min(mx, st.panX)),
    panY: Math.max(-my, Math.min(my, st.panY)),
  }
}

/** Zoom by a factor keeping the logical point under `anchor` (screen px) where it is. */
export function zoomAt(
  vw: number,
  vh: number,
  st: ViewState,
  frame: Frame,
  factor: number,
  anchor: Pt,
  pad = 12,
): ViewState {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, st.zoom * factor))
  if (zoom === st.zoom) return st
  const v0 = fitView(vw, vh, pad, st.zoom, st.panX, st.panY, frame)
  const lx = (anchor.x - v0.x) / v0.scale
  const ly = (anchor.y - v0.y) / v0.scale
  const flat = fitView(vw, vh, pad, zoom, 0, 0, frame)
  return clampPan(
    vw,
    vh,
    { zoom, panX: anchor.x - lx * flat.scale - flat.x, panY: anchor.y - ly * flat.scale - flat.y },
    frame,
    pad,
  )
}
export function panBy(
  vw: number,
  vh: number,
  st: ViewState,
  frame: Frame,
  dx: number,
  dy: number,
  pad = 12,
): ViewState {
  return clampPan(vw, vh, { ...st, panX: st.panX + dx, panY: st.panY + dy }, frame, pad)
}
/** Two fingers on empty canvas: zoom by the change in distance about the midpoint, and pan with the midpoint. */
export function pinchView(
  vw: number,
  vh: number,
  start: ViewState,
  frame: Frame,
  a0: Pt,
  b0: Pt,
  a1: Pt,
  b1: Pt,
  pad = 12,
): ViewState {
  const d0 = Math.max(Math.hypot(b0.x - a0.x, b0.y - a0.y), 1e-6)
  const d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y)
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }
  const m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 }
  const zoomed = zoomAt(vw, vh, start, frame, d1 / d0, m0, pad)
  return panBy(vw, vh, zoomed, frame, m1.x - m0.x, m1.y - m0.y, pad)
}

/** Gesture arbitration. The first finger decides: on a layer the whole gesture belongs to that layer, on empty canvas to the view. */
export type Mode = 'idle' | 'item' | 'view'
export const modeOnDown = (mode: Mode, hitId: string | null): Mode =>
  mode !== 'idle' ? mode : hitId ? 'item' : 'view'
/** A tap (no real movement) on empty canvas deselects; moving it pans. */
export const TAP_SLOP = 6
export const isTap = (from: Pt, to: Pt): boolean => Math.hypot(to.x - from.x, to.y - from.y) <= TAP_SLOP
