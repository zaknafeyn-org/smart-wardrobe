import { EMPTY_FILTERS, type ItemFilters } from '@smart-wardrobe/database'

/** Number of filter groups in use. Search and the archive view are controls of their own and are not counted. */
export function activeFilterCount(f: ItemFilters): number {
  return [
    f.categoryId !== null,
    f.seasons.length > 0,
    f.tagIds.length > 0,
    f.colorIds.length + f.palette.length > 0,
    f.size.trim() !== '',
    f.locationIds.length > 0,
    f.favorite,
    f.usage !== 'any',
  ].filter(Boolean).length
}
export const hasAnyFilter = (f: ItemFilters) => activeFilterCount(f) > 0 || f.search.trim() !== ''
export function toggleIn<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}
/** Reset keeps the view (active or archive) the member is in. */
export const resetFilters = (f: ItemFilters): ItemFilters => ({ ...EMPTY_FILTERS, archived: f.archived })
