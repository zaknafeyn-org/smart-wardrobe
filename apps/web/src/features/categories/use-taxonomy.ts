import {
  createCategory,
  createSubcategory,
  deleteCategory,
  deleteSubcategory,
  listTaxonomy,
  renameCategory,
  renameSubcategory,
  reorderCategories,
  reorderSubcategories,
} from '@smart-wardrobe/database'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getClient } from '../../shared/supabase'

type Dest = { categoryId: string; subcategoryId?: string | null }

export function useTaxonomy(userId: string) {
  return useQuery({
    queryKey: ['taxonomy', userId],
    queryFn: () => listTaxonomy(getClient()),
    staleTime: 30_000,
  })
}

/** Every action refreshes the taxonomy, also on failure, so a stale view heals itself. */
export function useTaxonomyActions(userId: string) {
  const qc = useQueryClient()
  const c = getClient
  const run = async <T>(f: () => Promise<T>): Promise<T> => {
    try {
      return await f()
    } finally {
      await qc.invalidateQueries({ queryKey: ['taxonomy', userId] })
    }
  }
  return {
    addCategory: (label: string) => run(() => createCategory(c(), userId, label)),
    addChild: (parentId: string, label: string) => run(() => createSubcategory(c(), userId, parentId, label)),
    renameCategory: (id: string, label: string | null) => run(() => renameCategory(c(), id, label)),
    renameChild: (id: string, label: string | null) => run(() => renameSubcategory(c(), id, label)),
    reorderCategories: (ids: string[]) => run(() => reorderCategories(c(), ids)),
    reorderChildren: (parent: string, ids: string[]) => run(() => reorderSubcategories(c(), parent, ids)),
    removeCategory: (id: string, dest?: Dest) => run(() => deleteCategory(c(), id, dest)),
    removeChild: (id: string, dest?: Dest) => run(() => deleteSubcategory(c(), id, dest)),
  }
}

export type { Category, Subcategory } from '@smart-wardrobe/database'
