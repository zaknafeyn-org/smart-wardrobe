import {
  DataError,
  deletionImpact,
  purgeItem,
  type DeletionImpact,
  type OutfitImpact,
  type PurgeResult,
} from '@smart-wardrobe/database'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { getClient } from '../../shared/supabase'

export type { DeletionImpact, OutfitImpact, PurgeResult }

/** Always read fresh when the dialog opens: the member must confirm what is true now, not what a cache remembers. */
export function useDeletionImpact(userId: string, itemId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['deletion-impact', userId, itemId],
    queryFn: () => deletionImpact(getClient(), itemId),
    enabled,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
}

const lost = (e: unknown) => e instanceof DataError && e.code === 'request_failed'

/**
 * Removes the garment the member confirmed. One operation key belongs to one attempt: a lost connection is retried once
 * with it, and an attempt without an answer keeps it for the next click, so a repeat can only return the first result.
 * Afterwards everything that may have shown the garment or its outfits is refreshed.
 */
export function usePurge(userId: string) {
  const qc = useQueryClient()
  const attempts = useRef(new Map<string, string>())
  return async (itemId: string, observed: DeletionImpact): Promise<PurgeResult> => {
    const op = attempts.current.get(itemId) ?? crypto.randomUUID()
    attempts.current.set(itemId, op)
    const send = () => purgeItem(getClient(), itemId, observed, op)
    try {
      let result: PurgeResult
      try {
        result = await send()
      } catch (e) {
        if (!lost(e)) throw e
        result = await send()
      }
      attempts.current.delete(itemId)
      await Promise.all(
        ['items', 'item', 'taxonomy', 'outfits', 'outfit-start', 'outfit-garments'].map((k) =>
          qc.invalidateQueries({ queryKey: [k, userId] }),
        ),
      )
      return result
    } catch (e) {
      if (!lost(e)) attempts.current.delete(itemId)
      throw e
    }
  }
}
