/** Pure helpers for taxonomy display, uniqueness hints and ordering. */
export const normalizeName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

export function displayName(
  t: (key: string) => string,
  row: { seedKey: string | null; label: string | null },
): string {
  return row.label ?? t(`taxonomy.${row.seedKey}`)
}

/** Client-side guard for clashes with translated defaults, which SQL cannot see (ADR 0011). */
export function isNameTaken(siblingNames: readonly string[], candidate: string, ownName?: string): boolean {
  const c = normalizeName(candidate)
  return siblingNames.some(
    (n) => normalizeName(n) === c && (ownName === undefined || normalizeName(ownName) !== c),
  )
}

/** Returns the new id order after moving the item at `index` by `delta`, or null at the edges. */
export function moveId<T>(ids: readonly T[], index: number, delta: -1 | 1): T[] | null {
  const to = index + delta
  if (index < 0 || index >= ids.length || to < 0 || to >= ids.length) return null
  const next = [...ids]
  const [m] = next.splice(index, 1)
  next.splice(to, 0, m as T)
  return next
}

const KEYS: Record<string, string> = {
  duplicate_name: 'errDuplicate',
  invalid_name: 'errInvalid',
  destination_required: 'errDestination',
  invalid_destination: 'errDestination',
  stale_order: 'errStale',
}
/** Maps a stable data error code to a translation key under the given namespace (`manage` or `dict`). */
export const errorKey = (ns: 'manage' | 'dict', e: unknown): string => {
  const code = (e as { code?: string } | null)?.code ?? ''
  const k = KEYS[code] ?? 'errGeneric'
  return ns === 'dict' && k !== 'errDuplicate' && k !== 'errInvalid' ? 'dict.errGeneric' : `${ns}.${k}`
}
