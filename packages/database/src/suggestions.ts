import type { AppClient } from './client'
import { toDataError } from './errors'

export interface Suggestions {
  /** Tag ids, most used first. */
  tagIds: string[]
  /** Brand names, most used first. */
  brands: string[]
}
/** The owner's most used tags and brands among active garments of a category (row level security scopes the rows). */
export async function suggestForCategory(c: AppClient, categoryId: string, limit = 5): Promise<Suggestions> {
  const { data, error } = await c.rpc('suggest_for_category', { p_category: categoryId, p_limit: limit })
  if (error) throw toDataError(error)
  const rows = (data ?? []) as { kind: string; ref: string; uses: number }[]
  const by = (k: string) =>
    rows
      .filter((r) => r.kind === k)
      .sort((a, b) => Number(b.uses) - Number(a.uses) || a.ref.localeCompare(b.ref))
      .map((r) => r.ref)
  return { tagIds: by('tag'), brands: by('brand') }
}
