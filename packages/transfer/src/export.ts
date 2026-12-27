import { zipSync } from 'fflate'
import { backupSchema, BACKUP_FORMAT, BACKUP_VERSION, checkBackup, type Backup } from './backup-schema'
import { csvLine, joinMulti, TransferError } from './csv'
import { SEASONS, type Season } from './manifest'

export const GROUP_SIZE = 100

/** ASCII file-name stem: portable across systems, never empty. */
export const slug = (s: string): string =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '') || 'item'

/** Returns `stem.ext`, or `stem-2.ext`, `stem-3.ext` ... when the name is taken; the case-folded name is what must be unique. */
export function uniqueName(stem: string, ext: string, taken: Set<string>): string {
  for (let n = 1; ; n++) {
    const name = n === 1 ? `${stem}.${ext}` : `${stem}-${n}.${ext}`
    if (!taken.has(name.toLowerCase())) {
      taken.add(name.toLowerCase())
      return name
    }
  }
}

export const seasonsCell = (s: readonly Season[]): string =>
  s.length === 4 && SEASONS.every((x) => s.includes(x))
    ? 'all'
    : joinMulti(SEASONS.filter((x) => s.includes(x)))

export interface ExportGarment {
  name: string | null
  /** Canonical English name of a seeded category, else the owner's label. */
  category: string
  subcategory: string | null
  seasons: Season[]
  tags: string[]
  size: string | null
  location: string | null
  brand: string | null
  colors: string[]
  notes: string | null
  favorite: boolean
  /** Optimized main image (WebP). */
  image: Uint8Array
}
export const MANIFEST_HEADER = [
  'image',
  'name',
  'category',
  'subcategory',
  'seasons',
  'tags',
  'size',
  'location',
  'brand',
  'colors',
  'notes',
  'favorite',
] as const

export interface ZipFile {
  path: string
  bytes: Uint8Array
}

/** One complete, importable ZIP per group of at most 100 garments. */
export function garmentZips(
  garments: readonly ExportGarment[],
  size = GROUP_SIZE,
): { name: string; files: ZipFile[] }[] {
  const groups: ExportGarment[][] = []
  for (let i = 0; i < garments.length; i += size) groups.push(garments.slice(i, i + size))
  return groups.map((g, gi) => {
    const taken = new Set<string>()
    const files: ZipFile[] = []
    const lines = [csvLine([...MANIFEST_HEADER])]
    for (const x of g) {
      const path = `images/${uniqueName(slug(x.name ?? x.category), 'webp', taken)}`
      files.push({ path, bytes: x.image })
      lines.push(
        csvLine([
          path,
          x.name ?? '',
          x.category,
          x.subcategory ?? '',
          seasonsCell(x.seasons),
          joinMulti(x.tags),
          x.size ?? '',
          x.location ?? '',
          x.brand ?? '',
          joinMulti(x.colors),
          x.notes ?? '',
          x.favorite ? 'true' : 'false',
        ]),
      )
    }
    files.unshift({ path: 'manifest.csv', bytes: new TextEncoder().encode(lines.join('\n') + '\n') })
    return { name: `smart-wardrobe-garments-${gi + 1}-of-${groups.length}.zip`, files }
  })
}

export interface ExportOutfit {
  title: string | null
  description: string | null
  mood: string | null
  occasion: string | null
  seasons: Season[]
  favorite: boolean
  tags: string[]
  publishedAt: string | null
  outdated: boolean
  /** Rendered picture of the publication (WebP). */
  image: Uint8Array
}
export const OUTFIT_HEADER = [
  'file',
  'title',
  'description',
  'mood',
  'occasion',
  'seasons',
  'favorite',
  'tags',
  'published_at',
  'preview_outdated',
] as const

/** Published outfits only; the caller never passes drafts. */
export function outfitZip(outfits: readonly ExportOutfit[]): { name: string; files: ZipFile[] } {
  const taken = new Set<string>()
  const files: ZipFile[] = []
  const lines = [csvLine([...OUTFIT_HEADER])]
  for (const o of outfits) {
    const path = `outfits/${uniqueName(slug(o.title ?? 'outfit'), 'webp', taken)}`
    files.push({ path, bytes: o.image })
    lines.push(
      csvLine([
        path,
        o.title ?? '',
        o.description ?? '',
        o.mood ?? '',
        o.occasion ?? '',
        seasonsCell(o.seasons),
        o.favorite ? 'true' : 'false',
        joinMulti(o.tags),
        o.publishedAt ?? '',
        o.outdated ? 'true' : 'false',
      ]),
    )
  }
  files.unshift({ path: 'manifest.csv', bytes: new TextEncoder().encode(lines.join('\n') + '\n') })
  return { name: 'smart-wardrobe-outfits.zip', files }
}

/** Stores files; WebP is already compressed, text is deflated. Refuses any path that could escape on extraction. */
export function buildZip(files: readonly ZipFile[]): Uint8Array {
  const tree: Record<string, [Uint8Array, { level: 0 | 6 }]> = {}
  for (const f of files) {
    if (f.path.startsWith('/') || f.path.includes('..') || f.path.includes('\\') || tree[f.path])
      throw new TransferError('unsafe_path', f.path)
    tree[f.path] = [f.bytes, { level: /\.(webp|png|jpe?g)$/i.test(f.path) ? 0 : 6 }]
  }
  return zipSync(tree)
}

/** `sha256sum`-style lines: `<hex>  <path>`. */
export const checksums = (entries: readonly { path: string; sha256: string }[]): string =>
  entries.map((e) => `${e.sha256}  ${e.path}`).join('\n') + '\n'

/* ---------------------------------------------------------------------------------------------------------------- */

export interface VersionSource {
  meta: {
    title: string | null
    description: string | null
    mood: string | null
    occasion: string | null
    seasons: Season[]
    favorite: boolean
    tagIds: string[]
  }
  composition: {
    schemaVersion: 1
    aspectRatio: '4:5' | '1:1' | '5:4'
    background: string | null
    items: {
      clothingId: string
      centerX: number
      centerY: number
      width: number
      height: number
      rotation: number
      flipX: boolean
      zIndex: number
    }[]
  }
  updatedAt: string
  publishedAt: string | null
}
export interface BackupSource {
  exportedAt: string
  settings: Backup['settings']
  categories: { id: string; seedKey: string | null; label: string | null; rank: number }[]
  subcategories: {
    id: string
    parentId: string
    seedKey: string | null
    label: string | null
    rank: number
  }[]
  locations: { id: string; label: string }[]
  colors: { id: string; label: string; hex: string | null }[]
  tags: { id: string; label: string }[]
  assets: { id: string; width: number; height: number; bytes: number; hasAlpha: boolean; sha256: string }[]
  garments: {
    id: string
    name: string | null
    categoryId: string
    subcategoryId: string | null
    assetId: string | null
    size: string | null
    brand: string | null
    locationId: string | null
    seasons: Season[]
    notes: string | null
    favorite: boolean
    archived: boolean
    createdAt: string
    tagIds: string[]
    colorIds: string[]
    palette: string[]
  }[]
  outfits: { id: string; published: VersionSource | null; draft: VersionSource | null }[]
}

/** Maps database ids to short backup-local ids, so the file says nothing about the account. */
class Ids {
  private readonly map = new Map<string, string>()
  constructor(private readonly prefix: string) {}
  of(real: string): string {
    let v = this.map.get(real)
    if (!v) {
      v = `${this.prefix}${this.map.size + 1}`
      this.map.set(real, v)
    }
    return v
  }
  /** The id of something that must already have been added; unknown ids stay unknown and fail validation. */
  ref(real: string): string {
    return this.map.get(real) ?? `missing-${real.slice(0, 8)}`
  }
}

/** Assembles backup.json content and validates it with the shared schema before it can be written. */
export function buildBackup(s: BackupSource): Backup {
  const cat = new Ids('c')
  const sub = new Ids('s')
  const loc = new Ids('l')
  const col = new Ids('k')
  const tag = new Ids('t')
  const ast = new Ids('a')
  const gar = new Ids('g')
  const out = new Ids('o')
  for (const x of s.categories) cat.of(x.id)
  for (const x of s.subcategories) sub.of(x.id)
  for (const x of s.locations) loc.of(x.id)
  for (const x of s.colors) col.of(x.id)
  for (const x of s.tags) tag.of(x.id)
  for (const x of s.assets) ast.of(x.id)
  for (const x of s.garments) gar.of(x.id)
  const version = (v: VersionSource | null) =>
    v && {
      meta: { ...v.meta, tagIds: v.meta.tagIds.map((t) => tag.ref(t)) },
      composition: {
        ...v.composition,
        items: v.composition.items.map((p) => ({ ...p, clothingId: gar.ref(p.clothingId) })),
      },
      updatedAt: v.updatedAt,
      publishedAt: v.publishedAt,
    }
  const backup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: s.exportedAt,
    settings: s.settings,
    categories: s.categories.map((x) => ({
      id: cat.ref(x.id),
      seedKey: x.seedKey,
      label: x.label,
      rank: x.rank,
    })),
    subcategories: s.subcategories.map((x) => ({
      id: sub.ref(x.id),
      categoryId: cat.ref(x.parentId),
      seedKey: x.seedKey,
      label: x.label,
      rank: x.rank,
    })),
    locations: s.locations.map((x) => ({ id: loc.ref(x.id), label: x.label })),
    colors: s.colors.map((x) => ({ id: col.ref(x.id), label: x.label, hex: x.hex })),
    tags: s.tags.map((x) => ({ id: tag.ref(x.id), label: x.label })),
    assets: s.assets.map((x) => ({
      id: ast.ref(x.id),
      path: `assets/${ast.ref(x.id)}.webp`,
      sha256: x.sha256,
      width: x.width,
      height: x.height,
      bytes: x.bytes,
      hasAlpha: x.hasAlpha,
    })),
    garments: s.garments.map((g) => ({
      id: gar.ref(g.id),
      name: g.name,
      categoryId: cat.ref(g.categoryId),
      subcategoryId: g.subcategoryId === null ? null : sub.ref(g.subcategoryId),
      assetId: g.assetId === null ? null : ast.ref(g.assetId),
      size: g.size,
      brand: g.brand,
      locationId: g.locationId === null ? null : loc.ref(g.locationId),
      seasons: g.seasons,
      notes: g.notes,
      favorite: g.favorite,
      archived: g.archived,
      createdAt: g.createdAt,
      tagIds: g.tagIds.map((t) => tag.ref(t)),
      colorIds: g.colorIds.map((c) => col.ref(c)),
      palette: g.palette,
    })),
    outfits: s.outfits.map((o) => ({
      id: out.of(o.id),
      published: version(o.published),
      draft: version(o.draft),
    })),
  }
  const parsed = backupSchema.safeParse(backup)
  if (!parsed.success) throw new TransferError('backup_invalid', parsed.error.issues[0]?.path.join('.'))
  const problems = checkBackup(parsed.data)
  if (problems.length)
    throw new TransferError('backup_refs', `${problems[0]!.where}:${problems[0]!.id}:${problems[0]!.code}`)
  return parsed.data
}
