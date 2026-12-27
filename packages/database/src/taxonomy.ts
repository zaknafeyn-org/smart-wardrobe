import type { AppClient } from './client'
import { DataError, toDataError } from './errors'

export interface Subcategory {
  id: string
  parentId: string
  seedKey: string | null
  label: string | null
  rank: number
  itemCount: number
}
export interface Category {
  id: string
  seedKey: string | null
  label: string | null
  rank: number
  itemCount: number
  children: Subcategory[]
}

export async function listTaxonomy(client: AppClient): Promise<Category[]> {
  const [cats, subs, counts] = await Promise.all([
    client.from('categories').select('id, seed_key, label, rank').order('rank').order('id'),
    client.from('subcategories').select('id, parent_id, seed_key, label, rank').order('rank').order('id'),
    client.rpc('taxonomy_item_counts'),
  ])
  if (cats.error || subs.error || counts.error) throw new DataError('request_failed')
  const byCat = new Map<string, number>()
  const bySub = new Map<string, number>()
  for (const r of counts.data ?? []) {
    byCat.set(r.category_id, (byCat.get(r.category_id) ?? 0) + Number(r.item_count))
    if (r.subcategory_id) bySub.set(r.subcategory_id, Number(r.item_count))
  }
  return cats.data.map((c) => ({
    id: c.id,
    seedKey: c.seed_key,
    label: c.label,
    rank: c.rank,
    itemCount: byCat.get(c.id) ?? 0,
    children: subs.data
      .filter((s) => s.parent_id === c.id)
      .map((s) => ({
        id: s.id,
        parentId: s.parent_id,
        seedKey: s.seed_key,
        label: s.label,
        rank: s.rank,
        itemCount: bySub.get(s.id) ?? 0,
      })),
  }))
}

const ok = (error: { code?: string; message?: string } | null) => {
  if (error) throw toDataError(error)
}
export const createCategory = async (c: AppClient, owner: string, label: string) =>
  ok((await c.from('categories').insert({ owner, label: label.trim() })).error)
export const createSubcategory = async (c: AppClient, owner: string, parentId: string, label: string) =>
  ok((await c.from('subcategories').insert({ owner, parent_id: parentId, label: label.trim() })).error)
/** `null` restores the translated default of a seeded row. */
export const renameCategory = async (c: AppClient, id: string, label: string | null) =>
  ok(
    (
      await c
        .from('categories')
        .update({ label: label?.trim() ?? null })
        .eq('id', id)
    ).error,
  )
export const renameSubcategory = async (c: AppClient, id: string, label: string | null) =>
  ok(
    (
      await c
        .from('subcategories')
        .update({ label: label?.trim() ?? null })
        .eq('id', id)
    ).error,
  )
export const reorderCategories = async (c: AppClient, ids: string[]) =>
  ok((await c.rpc('reorder_categories', { ordered_ids: ids })).error)
export const reorderSubcategories = async (c: AppClient, parent: string, ids: string[]) =>
  ok((await c.rpc('reorder_subcategories', { parent, ordered_ids: ids })).error)

export async function deleteCategory(
  c: AppClient,
  id: string,
  dest?: { categoryId: string; subcategoryId?: string | null },
): Promise<number> {
  const { data, error } = await c.rpc('delete_category', {
    category: id,
    dest_category: dest?.categoryId,
    dest_subcategory: dest?.subcategoryId ?? undefined,
  })
  ok(error)
  return data ?? 0
}
export async function deleteSubcategory(
  c: AppClient,
  id: string,
  dest?: { categoryId: string; subcategoryId?: string | null },
): Promise<number> {
  const { data, error } = await c.rpc('delete_subcategory', {
    subcategory: id,
    dest_category: dest?.categoryId,
    dest_subcategory: dest?.subcategoryId ?? undefined,
  })
  ok(error)
  return data ?? 0
}
