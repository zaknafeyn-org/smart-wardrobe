import type { AppClient } from './client'
import { DataError } from './errors'

export interface Capacity {
  itemsLeft: number
  bytesLeft: number
}

/** What the member can still add, from their own quota and usage rows. Reserved space counts as used. */
export async function getCapacity(c: AppClient): Promise<Capacity> {
  const [q, u] = await Promise.all([
    c.from('user_quotas').select('max_items, max_bytes').maybeSingle(),
    c.from('usage').select('item_count, reserved_items, stored_bytes, reserved_bytes').maybeSingle(),
  ])
  if (q.error || u.error || !q.data || !u.data) throw new DataError('request_failed')
  return {
    itemsLeft: Math.max(0, q.data.max_items - u.data.item_count - u.data.reserved_items),
    bytesLeft: Math.max(
      0,
      Number(q.data.max_bytes) - Number(u.data.stored_bytes) - Number(u.data.reserved_bytes),
    ),
  }
}
