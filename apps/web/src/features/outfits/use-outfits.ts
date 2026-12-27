import {
  DataError,
  duplicateOutfit,
  garmentsFor,
  listOutfits,
  type OutfitCursor,
  type OutfitView,
} from '@smart-wardrobe/database'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { getClient } from '../../shared/supabase'
import { isUuid } from '../wardrobe/use-items'
import { loadStart } from './outfit-load'

export type { OutfitCard, OutfitView } from '@smart-wardrobe/database'

export function useOutfits(
  userId: string,
  view: OutfitView,
  garments: readonly string[] = [],
  match: 'any' | 'all' = 'any',
  pageSize = 24,
) {
  return useInfiniteQuery({
    queryKey: ['outfits', userId, view, garments, match, pageSize],
    queryFn: ({ pageParam, signal }) =>
      listOutfits(getClient(), view, null, pageParam, pageSize, signal, [...garments], match),
    initialPageParam: null as OutfitCursor | null,
    getNextPageParam: (last) => last.next,
    staleTime: Infinity, // saves and deletes invalidate explicitly
    gcTime: Infinity,
  })
}

/** Always fetched fresh when the editor opens: starting from a cached copy could hide another device's newer save. */
export function useStart(userId: string, id: string) {
  return useQuery({
    queryKey: ['outfit-start', userId, id],
    queryFn: () => loadStart(getClient(), id),
    enabled: isUuid(id),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
}

/** Outfits that contain one garment, from its detail: published ones, or the private drafts that reference it. */
export function useLinkedOutfits(
  userId: string,
  garmentId: string,
  view: OutfitView = 'published',
  limit = 6,
) {
  return useQuery({
    queryKey: ['outfits', userId, 'linked', view, garmentId, limit],
    queryFn: ({ signal }) => listOutfits(getClient(), view, null, null, limit, signal, [garmentId]),
    enabled: isUuid(garmentId),
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

/** Names of the garments in a filter, archived ones included. */
export function useGarmentNames(userId: string, ids: readonly string[]) {
  return useQuery({
    queryKey: ['outfit-garments', userId, ids],
    queryFn: () => garmentsFor(getClient(), [...ids]),
    enabled: ids.length > 0,
    staleTime: 60_000,
  })
}

/**
 * Copies an outfit into a new private draft. The new id and the operation key belong to an attempt: a lost connection is
 * retried once with the same pair, and an attempt that ended without an answer keeps its pair for the next click, so a
 * repeated request can only ever return the first copy. A refusal from the server ends the attempt.
 */
export function useDuplicate(userId: string) {
  const qc = useQueryClient()
  const attempts = useRef(new Map<string, { id: string; op: string }>())
  return async (source: string): Promise<{ id: string; omitted: number }> => {
    const attempt = attempts.current.get(source) ?? { id: crypto.randomUUID(), op: crypto.randomUUID() }
    attempts.current.set(source, attempt)
    const send = () => duplicateOutfit(getClient(), source, attempt.id, attempt.op)
    try {
      let result
      try {
        result = await send()
      } catch (e) {
        if (!(e instanceof DataError && e.code === 'request_failed')) throw e
        result = await send()
      }
      attempts.current.delete(source)
      await qc.invalidateQueries({ queryKey: ['outfits', userId] })
      return { id: attempt.id, omitted: result.omitted }
    } catch (e) {
      if (!(e instanceof DataError && e.code === 'request_failed')) attempts.current.delete(source)
      throw e
    }
  }
}
