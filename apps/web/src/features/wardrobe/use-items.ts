import {
  bulkUpdate,
  ensureTag,
  getItem,
  listItems,
  updateItem,
  type BulkOp,
  type Cursor,
  type ItemFilters,
  type ItemPatch,
  type ItemSort,
} from '@smart-wardrobe/database'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { getClient } from '../../shared/supabase'
import { images } from './thumbs'

export type {
  Item,
  ItemFilters,
  ItemPatch,
  ItemSort,
  PaletteKey,
  Season,
  BulkOp,
} from '@smart-wardrobe/database'
export { PALETTE, SEASONS } from '@smart-wardrobe/database'

/** The list is keyed by everything that shapes it, so a changed filter is a different query and never mixes pages. */
export function useItems(userId: string, filters: ItemFilters, sort: ItemSort, pageSize: number) {
  return useInfiniteQuery({
    queryKey: ['items', userId, filters, sort, pageSize],
    queryFn: ({ pageParam, signal }) => listItems(getClient(), filters, sort, pageParam, pageSize, signal),
    initialPageParam: null as Cursor | null,
    getNextPageParam: (last) => last.next,
    // Loaded batches survive leaving and returning to the grid; writes invalidate them explicitly.
    staleTime: Infinity,
    gcTime: Infinity, // sign-out and identity changes clear the whole cache
  })
}

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)

/** `id` may be empty or malformed (a hand-edited link): that is simply "no such item", never a request. */
export function useItem(userId: string, id: string) {
  return useQuery({
    queryKey: ['item', userId, id],
    queryFn: () => getItem(getClient(), id),
    enabled: isUuid(id),
    staleTime: 30_000,
  })
}

/** Every write refreshes the lists, the item and the category counts, also on failure, so a stale view heals itself. */
export function useItemActions(userId: string) {
  const qc = useQueryClient()
  const run = async <T>(f: () => Promise<T>): Promise<T> => {
    try {
      return await f()
    } finally {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['items', userId] }),
        qc.invalidateQueries({ queryKey: ['item', userId] }),
        qc.invalidateQueries({ queryKey: ['taxonomy', userId] }),
      ])
    }
  }
  return {
    update: (id: string, revision: number, patch: ItemPatch) =>
      run(() => updateItem(getClient(), id, revision, patch)),
    bulk: (ids: string[], op: BulkOp) => run(() => bulkUpdate(getClient(), ids, op)),
    ensureTag: async (label: string) => {
      const t = await ensureTag(getClient(), userId, label)
      await qc.invalidateQueries({ queryKey: ['dictionary', userId, 'tags'] })
      return t
    },
  }
}

/** Object URL for a stored image; undefined while loading or when the image is unavailable. */
export function useImageUrl(key: string | null | undefined): string | undefined {
  const [state, setState] = useState<{ key: string; url: string } | null>(null)
  useEffect(() => {
    if (!key) return
    let live = true
    images.url(key).then(
      (url) => live && setState({ key, url }),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [key])
  return state && state.key === key ? state.url : undefined
}
