import { EMPTY_FILTERS } from '@smart-wardrobe/database'
import { useEffect, useMemo, useState } from 'react'
import { useItems, type Item } from '../wardrobe/use-items'

/** Active garments for placing, newest first, optionally narrowed by a debounced search. Archived garments are never listed. */
export function usePicker(userId: string, search: string, enabled: boolean) {
  const [term, setTerm] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 250)
    return () => clearTimeout(t)
  }, [search])
  const filters = useMemo(() => ({ ...EMPTY_FILTERS, search: term, archived: false }), [term])
  const q = useItems(userId, filters, 'created_desc', 50)
  const items: Item[] = enabled ? (q.data?.pages.flatMap((p) => p.items) ?? []) : []
  return {
    items,
    loading: q.isPending,
    hasMore: !!q.hasNextPage,
    more: () => void q.fetchNextPage(),
    fetching: q.isFetchingNextPage,
    error: q.isError,
  }
}
