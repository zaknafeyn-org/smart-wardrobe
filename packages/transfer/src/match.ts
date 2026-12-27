import type { ManifestRow } from './manifest'

export const normLabel = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase()

/** What the owner already has. `names` of a category holds every spelling that should match: own label or translated
 *  default, plus the canonical (English) seed name. */
export interface Catalog {
  categories: { id: string; names: string[]; children: { id: string; names: string[] }[] }[]
  tags: { id: string; label: string }[]
  locations: { id: string; label: string }[]
  /** Custom colors only; the fixed palette is `palette`. */
  colors: { id: string; label: string }[]
  palette: readonly string[]
}

export type NeedKind = 'category' | 'subcategory' | 'tag' | 'location' | 'color'
export interface Need {
  kind: NeedKind
  label: string
  /** Category label for a subcategory. */
  parent?: string
}
export const needKey = (n: Need): string =>
  `${n.kind}|${n.parent ? normLabel(n.parent) : ''}|${normLabel(n.label)}`

export interface Resolved {
  categoryId: string | null
  subcategoryId: string | null
  tagIds: string[]
  locationId: string | null
  colorIds: string[]
  palette: string[]
  /** New labels this row cannot import without. */
  needs: Need[]
  /** Field and stable code for matches that cannot be resolved at all. */
  errors: { field: string; code: string }[]
}

function pick<T>(hits: T[]): { hit: T | null; ambiguous: boolean } {
  return hits.length === 1
    ? { hit: hits[0] as T, ambiguous: false }
    : { hit: null, ambiguous: hits.length > 1 }
}

export function resolveRow(r: ManifestRow, c: Catalog): Resolved {
  const out: Resolved = {
    categoryId: null,
    subcategoryId: null,
    tagIds: [],
    locationId: null,
    colorIds: [],
    palette: [],
    needs: [],
    errors: [],
  }
  const catKey = normLabel(r.category)
  const cat = pick(c.categories.filter((x) => x.names.some((n) => normLabel(n) === catKey)))
  if (cat.ambiguous) out.errors.push({ field: 'category', code: 'ambiguous_label' })
  else if (cat.hit) out.categoryId = cat.hit.id
  else out.needs.push({ kind: 'category', label: r.category })

  if (r.subcategory && !cat.ambiguous) {
    const subKey = normLabel(r.subcategory)
    const sub = cat.hit
      ? pick(cat.hit.children.filter((x) => x.names.some((n) => normLabel(n) === subKey)))
      : { hit: null, ambiguous: false }
    if (sub.ambiguous) out.errors.push({ field: 'subcategory', code: 'ambiguous_label' })
    else if (sub.hit) out.subcategoryId = sub.hit.id
    else out.needs.push({ kind: 'subcategory', label: r.subcategory, parent: r.category })
  }

  for (const t of r.tags) {
    const hit = pick(c.tags.filter((x) => normLabel(x.label) === normLabel(t)))
    if (hit.ambiguous) out.errors.push({ field: 'tags', code: 'ambiguous_label' })
    else if (hit.hit) out.tagIds.push(hit.hit.id)
    else out.needs.push({ kind: 'tag', label: t })
  }
  if (r.location) {
    const hit = pick(c.locations.filter((x) => normLabel(x.label) === normLabel(r.location)))
    if (hit.ambiguous) out.errors.push({ field: 'location', code: 'ambiguous_label' })
    else if (hit.hit) out.locationId = hit.hit.id
    else out.needs.push({ kind: 'location', label: r.location })
  }
  for (const col of r.colors) {
    const k = normLabel(col)
    const key = c.palette.find((p) => p === k)
    if (key) {
      if (!out.palette.includes(key)) out.palette.push(key)
      continue
    }
    const hit = pick(c.colors.filter((x) => normLabel(x.label) === k))
    if (hit.ambiguous) out.errors.push({ field: 'colors', code: 'ambiguous_label' })
    else if (hit.hit) out.colorIds.push(hit.hit.id)
    else out.needs.push({ kind: 'color', label: col })
  }
  return out
}
