import { listOutfits, type OutfitCursor, type OutfitView } from '@smart-wardrobe/database'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { getClient } from '../../shared/supabase'
import { isUuid } from '../wardrobe/use-items'
import { loadStart } from './outfit-load'

export type { OutfitCard, OutfitView } from '@smart-wardrobe/database'

export function useOutfits(userId: string, view: OutfitView, pageSize = 24) {
  return useInfiniteQuery({
    queryKey: ['outfits', userId, view, pageSize],
    queryFn: ({ pageParam, signal }) => listOutfits(getClient(), view, null, pageParam, pageSize, signal),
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
