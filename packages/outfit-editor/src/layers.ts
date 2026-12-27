import { clamp01, type Composition, type Placement } from '@smart-wardrobe/domain'
import { normalizeDeg } from './editor-math'

/** Smallest and largest placement box, as fractions of the frame. */
export const MIN_BOX = 0.05
export const MAX_BOX = 1.5

const renumber = (items: Placement[]): Placement[] => items.map((p, i) => ({ ...p, zIndex: i }))
const ordered = (c: Composition): Placement[] => [...c.items].sort((a, b) => a.zIndex - b.zIndex)
const patchOne = (c: Composition, id: string, f: (p: Placement) => Placement): Composition => {
  if (!c.items.some((p) => p.clothingId === id)) return c
  return { ...c, items: c.items.map((p) => (p.clothingId === id ? f(p) : p)) }
}

/** Removes a layer and closes the gap in the stacking order (validate rejects gaps). */
export function removeLayer(c: Composition, id: string): Composition {
  if (!c.items.some((p) => p.clothingId === id)) return c
  return { ...c, items: renumber(ordered(c).filter((p) => p.clothingId !== id)) }
}

export type Order = 'front' | 'forward' | 'backward' | 'back'
/** Moves a layer in the stack; returns the same object when nothing changes, so callers can skip a history step. */
export function moveLayer(c: Composition, id: string, to: Order): Composition {
  const list = ordered(c)
  const i = list.findIndex((p) => p.clothingId === id)
  if (i < 0) return c
  const j =
    to === 'front'
      ? list.length - 1
      : to === 'back'
        ? 0
        : to === 'forward'
          ? Math.min(list.length - 1, i + 1)
          : Math.max(0, i - 1)
  if (j === i) return c
  const [p] = list.splice(i, 1)
  list.splice(j, 0, p as Placement)
  return { ...c, items: renumber(list) }
}

export const flipLayer = (c: Composition, id: string): Composition =>
  patchOne(c, id, (p) => ({ ...p, flipX: !p.flipX }))
export const rotateLayer = (c: Composition, id: string, deg: number): Composition =>
  patchOne(c, id, (p) => ({ ...p, rotation: normalizeDeg(p.rotation + deg) }))
/** Proportional resize about the center, bounded so a layer is always recoverable. */
export const scaleLayer = (c: Composition, id: string, factor: number): Composition =>
  patchOne(c, id, (p) => {
    const k = Math.min(
      MAX_BOX / Math.max(p.width, p.height),
      Math.max(MIN_BOX / Math.min(p.width, p.height), factor),
    )
    return { ...p, width: p.width * k, height: p.height * k }
  })
/** Moves by a fraction of the frame, keeping the center inside it. */
export const nudgeLayer = (c: Composition, id: string, dx: number, dy: number): Composition =>
  patchOne(c, id, (p) => ({ ...p, centerX: clamp01(p.centerX + dx), centerY: clamp01(p.centerY + dy) }))
export const replaceLayer = (c: Composition, id: string, next: Placement): Composition =>
  patchOne(c, id, () => next)

/** Layers from top of the stack to bottom, the order a layers panel shows. */
export const topDown = (c: Composition): Placement[] => ordered(c).reverse()
/** Where a newly added layer lands: a small cascade so consecutive picks do not hide each other. */
export const cascadeSpot = (
  count: number,
): { centerX: number; centerY: number; width: number; height: number } => ({
  centerX: 0.5 + ((count % 5) - 2) * 0.04,
  centerY: 0.5 + ((count % 5) - 2) * 0.04,
  width: 0.5,
  height: 0.5,
})
