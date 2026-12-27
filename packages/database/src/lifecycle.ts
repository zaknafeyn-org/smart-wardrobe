import { toDataError } from './errors'
import type { AppClient } from './client'

/** What happens to one outfit when a garment is removed for good. */
export type PurgeOutcome = 'delete_outfit' | 'remove_publication' | 'discard_draft' | 'remove_layers'
export interface VersionImpact {
  layers: number
  remaining: number
  title: string | null
}
export interface OutfitImpact {
  id: string
  revision: number
  published: VersionImpact | null
  draft: VersionImpact | null
  outcome: PurgeOutcome
}
/**
 * The preview of a permanent removal. Hand the same value back to `purgeItem`: the server compares it with the data as it
 * is then and refuses (`impact_changed`) when anything differs, so the member only ever confirms what they saw.
 */
export interface DeletionImpact {
  item: { id: string; revision: number; archived: boolean; name: string | null }
  outfits: OutfitImpact[]
  /** Live share links that stop working, per outfit whose publication goes. */
  links: { outfit: string; title: string | null; count: number }[]
}
export interface PurgeResult {
  removedOutfits: string[]
  changedOutfits: string[]
}

export async function deletionImpact(c: AppClient, item: string): Promise<DeletionImpact> {
  const { data, error } = await c.rpc('deletion_impact', { p_item: item })
  if (error) throw toDataError(error)
  return data as unknown as DeletionImpact
}

/** Removes an archived garment, its image and its references. `op` makes a retry after a lost answer return the first answer. */
export async function purgeItem(
  c: AppClient,
  item: string,
  observed: DeletionImpact,
  op: string,
): Promise<PurgeResult> {
  const { data, error } = await c.rpc('purge_item', {
    p_item: item,
    p_observed: observed as unknown as never,
    p_op: op,
  })
  if (error) throw toDataError(error)
  return data as unknown as PurgeResult
}
