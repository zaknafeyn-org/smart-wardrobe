import type { Plan, PlanNeed, PlanRow } from '@smart-wardrobe/transfer'

export type RowStatus = 'pending' | 'working' | 'done' | 'failed' | 'skipped'
export interface RowState {
  status: RowStatus
  /** What happened to the photo's background, once it was prepared. */
  background?: 'transparent' | 'removed' | 'unavailable' | 'present'
  /** Stable code of the failure or skip reason. */
  code?: string
}
export type Decision = 'skip' | 'keep'

/** Rows the member can still import: valid, and not an unresolved duplicate they chose to skip. */
export function importable(
  plan: Plan,
  decisions: Readonly<Record<number, Decision>>,
  inWardrobe: ReadonlySet<number>,
): PlanRow[] {
  return plan.rows.filter((r) => {
    if (r.issues.length) return false
    const dup = r.duplicate ?? (inWardrobe.has(r.manifest.row) ? 'in_wardrobe' : null)
    return !dup || decisions[r.manifest.row] === 'keep'
  })
}

/** Needs that at least one importable row depends on; nothing else is worth asking about. */
export const neededNeeds = (plan: Plan, rows: readonly PlanRow[]): PlanNeed[] => {
  const live = new Set(rows.map((r) => r.manifest.row))
  return plan.needs.filter((n) => n.rows.some((x) => live.has(x)))
}

/** Estimated use: one item per row; bytes are an upper bound (the source files, before WebP optimization). */
export function estimate(
  rows: readonly PlanRow[],
  capacity: { itemsLeft: number; bytesLeft: number } | null,
): { items: number; bytes: number; overItems: boolean; overBytes: boolean } {
  const items = rows.length
  const bytes = rows.reduce((a, r) => a + r.bytes, 0)
  return {
    items,
    bytes,
    overItems: capacity ? items > capacity.itemsLeft : false,
    overBytes: capacity ? bytes > capacity.bytesLeft : false,
  }
}

const hex = (n: number, buf: Uint8Array) =>
  Array.from(buf.subarray(0, n), (b) => b.toString(16).padStart(2, '0')).join('')
/**
 * A v4-shaped UUID from a SHA-256 digest, so the same salt, row and image always give the same operation key.
 * Removing the background changes the stored bytes, so it is part of the operation: a different choice is a new key.
 */
export async function operationKey(
  salt: string,
  row: number,
  sourceHash: string,
  cutout = false,
  tolerance?: number,
  enclosed = false,
): Promise<string> {
  const d = new Uint8Array(
    await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(
        `${salt}|${row}|${sourceHash}${cutout ? '|cutout' : ''}${cutout && tolerance !== undefined ? `|t${tolerance}` : ''}${cutout && enclosed ? '|enclosed' : ''}`,
      ),
    ),
  )
  d[6] = ((d[6] ?? 0) & 0x0f) | 0x40
  d[8] = ((d[8] ?? 0) & 0x3f) | 0x80
  const h = hex(16, d)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`
}

/** Runs `work` over `items` with at most `limit` in flight. A thrown error is the caller's to handle inside `work`. */
export async function pool<T>(
  items: readonly T[],
  limit: number,
  work: (x: T) => Promise<void>,
): Promise<void> {
  let next = 0
  const lane = async () => {
    while (next < items.length) await work(items[next++] as T)
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane))
}
