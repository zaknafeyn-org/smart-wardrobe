/** Identity-scoped in-memory state registers a reset here; sign-out and identity changes call it next to the query cache clear. */
const resets = new Set<() => void>()
export function onSessionReset(fn: () => void): () => void {
  resets.add(fn)
  return () => void resets.delete(fn)
}
export function resetSession(): void {
  for (const fn of resets) fn()
}
