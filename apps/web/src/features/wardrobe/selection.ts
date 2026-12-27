/** Pure selection helpers. Selections are sets of item ids and are immutable values. */
export type Selection = ReadonlySet<string>
export const EMPTY_SELECTION: Selection = new Set()
export function toggle(sel: Selection, id: string): Selection {
  const next = new Set(sel)
  if (!next.delete(id)) next.add(id)
  return next
}
export const selectAll = (ids: readonly string[]): Selection => new Set(ids)
/** Drops ids that are no longer loaded (for example after archiving), so a bulk action never targets hidden items. */
export function keepLoaded(sel: Selection, loaded: readonly string[]): Selection {
  const have = new Set(loaded)
  const next = [...sel].filter((id) => have.has(id))
  return next.length === sel.size ? sel : new Set(next)
}
