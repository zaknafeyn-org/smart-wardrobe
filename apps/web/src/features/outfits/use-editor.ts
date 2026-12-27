import {
  MAX_LAYERS,
  addLayer,
  emptyComposition,
  setBackground,
  setRatio,
  type Composition,
  type Placement,
  type Ratio,
} from '@smart-wardrobe/domain'
import {
  History,
  cascadeSpot,
  flipLayer,
  moveLayer,
  nudgeLayer,
  removeLayer,
  replaceLayer,
  rotateLayer,
  scaleLayer,
  type Order,
} from '@smart-wardrobe/outfit-editor'
import { useCallback, useRef, useState } from 'react'

/** What the editor needs to know about a garment it shows. Placements keep only the id. */
export interface Garment {
  id: string
  name: string | null
  thumbKey: string | null
  mainKey: string | null
  /** Archived garments stay in an outfit that already uses them. */
  archived?: boolean
}
export type PickResult = 'added' | 'selected' | 'full'

/**
 * The composition being edited, its history and the selection. One history entry per gesture and per discrete action.
 * A gesture previews with `preview` (no history), then `end` records it as one step or `cancel` restores the start.
 */
export function useEditor(initial?: { comp: Composition; garments: Record<string, Garment> }) {
  const [hist] = useState(() => new History(initial?.comp ?? emptyComposition()))
  const [comp, setComp] = useState<Composition>(hist.present)
  const [selected, setSelected] = useState<string | null>(null)
  const [garments, setGarments] = useState<Record<string, Garment>>(initial?.garments ?? {})
  const [, bump] = useState(0)
  const live = useRef(comp)

  const show = useCallback((c: Composition) => {
    live.current = c
    setComp(c)
  }, [])
  const commit = useCallback(
    (next: Composition) => {
      if (next === live.current) return
      hist.commit(next)
      show(next)
      bump((n) => n + 1)
    },
    [hist, show],
  )
  const stillThere = (c: Composition, id: string | null) =>
    id && c.items.some((p) => p.clothingId === id) ? id : null

  const pick = useCallback(
    (g: Garment): PickResult => {
      const c = live.current
      if (c.items.some((p) => p.clothingId === g.id)) {
        setSelected(g.id)
        return 'selected'
      }
      if (c.items.length >= MAX_LAYERS) return 'full'
      setGarments((m) => ({ ...m, [g.id]: g }))
      commit(addLayer(c, g.id, cascadeSpot(c.items.length)))
      setSelected(g.id)
      return 'added'
    },
    [commit],
  )
  const act = useCallback(
    (f: (c: Composition, id: string) => Composition) => (id: string | null) =>
      id && commit(f(live.current, id)),
    [commit],
  )
  const undo = useCallback(() => {
    const c = hist.undo()
    show(c)
    setSelected((s) => stillThere(c, s))
    bump((n) => n + 1)
  }, [hist, show])
  const redo = useCallback(() => {
    const c = hist.redo()
    show(c)
    setSelected((s) => stillThere(c, s))
    bump((n) => n + 1)
  }, [hist, show])

  /** Replace everything with another version, e.g. after the member chose to reload. Nothing before it can be undone into it. */
  const load = useCallback(
    (c: Composition, g: Record<string, Garment>) => {
      hist.reset(c)
      show(c)
      setGarments(g)
      setSelected(null)
      bump((n) => n + 1)
    },
    [hist, show],
  )

  return {
    comp,
    load,
    selected,
    garments,
    canUndo: hist.depth > 0,
    canRedo: hist.redoDepth > 0,
    select: setSelected,
    pick,
    undo,
    redo,
    remove: useCallback(
      (id: string | null) => {
        if (!id) return
        commit(removeLayer(live.current, id))
        setSelected(null)
      },
      [commit],
    ),
    flip: act(flipLayer),
    rotate: useCallback(
      (id: string | null, deg: number) => id && commit(rotateLayer(live.current, id, deg)),
      [commit],
    ),
    scale: useCallback(
      (id: string | null, f: number) => id && commit(scaleLayer(live.current, id, f)),
      [commit],
    ),
    nudge: useCallback(
      (id: string | null, dx: number, dy: number) => id && commit(nudgeLayer(live.current, id, dx, dy)),
      [commit],
    ),
    order: useCallback(
      (id: string | null, to: Order) => id && commit(moveLayer(live.current, id, to)),
      [commit],
    ),
    ratio: useCallback((r: Ratio) => commit(setRatio(live.current, r)), [commit]),
    background: useCallback((b: string | null) => commit(setBackground(live.current, b)), [commit]),
    /** Gesture in progress: show the layer at `p`, record nothing. */
    preview: useCallback((id: string, p: Placement) => show(replaceLayer(live.current, id, p)), [show]),
    end: useCallback(() => {
      if (live.current === hist.present) return
      hist.commit(live.current)
      bump((n) => n + 1)
    }, [hist]),
    cancel: useCallback(() => show(hist.present), [hist, show]),
  }
}
