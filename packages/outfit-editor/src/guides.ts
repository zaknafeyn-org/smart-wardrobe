import type { AssetSize, Frame, Placement } from '@smart-wardrobe/domain'
import { drawSpec } from '@smart-wardrobe/domain'

export interface Bounds {
  left: number
  right: number
  top: number
  bottom: number
  cx: number
  cy: number
}
/** Axis-aligned bounds of a placement's drawn, rotated box, in logical pixels. */
export function boundsOf(p: Placement, asset: AssetSize, frame: Frame): Bounds {
  const d = drawSpec(p, asset, frame.W, frame.H)
  const r = (d.rotationDeg * Math.PI) / 180
  const hw = (Math.abs(d.drawW * Math.cos(r)) + Math.abs(d.drawH * Math.sin(r))) / 2
  const hh = (Math.abs(d.drawW * Math.sin(r)) + Math.abs(d.drawH * Math.cos(r))) / 2
  return { left: d.cx - hw, right: d.cx + hw, top: d.cy - hh, bottom: d.cy + hh, cx: d.cx, cy: d.cy }
}
export interface Guide {
  axis: 'x' | 'y'
  /** Logical position of the line. */
  at: number
}
export interface Target {
  placement: Placement
  asset: AssetSize
}
export const SNAP_PX = 6

function best(own: number[], targets: number[], tol: number): { delta: number; at: number } | null {
  let out: { delta: number; at: number } | null = null
  for (const o of own)
    for (const t of targets) {
      const delta = t - o
      if (Math.abs(delta) <= tol && (!out || Math.abs(delta) < Math.abs(out.delta))) out = { delta, at: t }
    }
  return out
}

/**
 * Snap a dragged placement to the frame's center and edges and to the centers and edges of the other layers.
 * `tolLogical` is the snap distance in logical pixels (callers divide a screen distance by the view scale).
 */
export function snapPlacement(
  p: Placement,
  asset: AssetSize,
  others: readonly Target[],
  frame: Frame,
  tolLogical: number,
): { placement: Placement; guides: Guide[] } {
  const b = boundsOf(p, asset, frame)
  const xs = [frame.W / 2, 0, frame.W]
  const ys = [frame.H / 2, 0, frame.H]
  for (const o of others) {
    const ob = boundsOf(o.placement, o.asset, frame)
    xs.push(ob.cx, ob.left, ob.right)
    ys.push(ob.cy, ob.top, ob.bottom)
  }
  const sx = best([b.cx, b.left, b.right], xs, tolLogical)
  const sy = best([b.cy, b.top, b.bottom], ys, tolLogical)
  const guides: Guide[] = []
  if (sx) guides.push({ axis: 'x', at: sx.at })
  if (sy) guides.push({ axis: 'y', at: sy.at })
  return {
    placement: {
      ...p,
      centerX: p.centerX + (sx?.delta ?? 0) / frame.W,
      centerY: p.centerY + (sy?.delta ?? 0) / frame.H,
    },
    guides,
  }
}
