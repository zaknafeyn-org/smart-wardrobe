import type { Item, ItemPatch, PaletteKey, Season } from '@smart-wardrobe/database'

/** Editable state of one item as plain form values. */
export interface EditForm {
  name: string
  categoryId: string
  subcategoryId: string
  size: string
  brand: string
  locationId: string
  seasons: Season[]
  notes: string
  favorite: boolean
  tagIds: string[]
  colorIds: string[]
  palette: PaletteKey[]
}
export const toForm = (i: Item): EditForm => ({
  name: i.name ?? '',
  categoryId: i.categoryId,
  subcategoryId: i.subcategoryId ?? '',
  size: i.size ?? '',
  brand: i.brand ?? '',
  locationId: i.locationId ?? '',
  seasons: i.seasons,
  notes: i.notes ?? '',
  favorite: i.favorite,
  tagIds: i.tagIds,
  colorIds: i.colorIds,
  palette: i.palette,
})
const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x))
const text = (s: string) => (s.trim() === '' ? null : s.trim())

/** Only what changed, so an edit never overwrites fields another session changed meanwhile (the revision check guards the rest). */
export function diffPatch(item: Item, f: EditForm): ItemPatch {
  const p: ItemPatch = {}
  if (text(f.name) !== item.name) p.name = text(f.name)
  if (f.categoryId !== item.categoryId) p.categoryId = f.categoryId
  if (f.categoryId !== item.categoryId || (f.subcategoryId || null) !== item.subcategoryId)
    p.subcategoryId = f.subcategoryId || null
  if (text(f.size) !== item.size) p.size = text(f.size)
  if (text(f.brand) !== item.brand) p.brand = text(f.brand)
  if (text(f.notes) !== item.notes) p.notes = text(f.notes)
  if ((f.locationId || null) !== item.locationId) p.locationId = f.locationId || null
  if (f.favorite !== item.favorite) p.favorite = f.favorite
  if (!sameSet(f.seasons, item.seasons)) p.seasons = f.seasons
  if (!sameSet(f.tagIds, item.tagIds)) p.tagIds = f.tagIds
  if (!sameSet(f.colorIds, item.colorIds) || !sameSet(f.palette, item.palette)) {
    p.colorIds = f.colorIds
    p.palette = f.palette
  }
  return p
}
