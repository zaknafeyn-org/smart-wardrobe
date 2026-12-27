import { z } from 'zod'
import { TransferError } from './csv'

export const BACKUP_FORMAT = 'smart-wardrobe'
export const BACKUP_VERSION = 1
export const MAX_LAYERS = 30

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'id')
const label = z.string().min(1).max(200)
const text = z.string().max(5000).nullable()
const season = z.enum(['spring', 'summer', 'autumn', 'winter'])
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const sha = z.string().regex(/^[0-9a-f]{64}$/)
const iso = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'date')
const PALETTE = [
  'black',
  'white',
  'grey',
  'beige',
  'brown',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'navy',
  'purple',
  'pink',
  'multicolor',
] as const
const finite = z.number().finite()

const placement = z.object({
  clothingId: id,
  centerX: finite.min(0).max(1),
  centerY: finite.min(0).max(1),
  width: finite.gt(0),
  height: finite.gt(0),
  rotation: finite,
  flipX: z.boolean(),
  zIndex: z.number().int().min(0),
})
const composition = z.object({
  schemaVersion: z.literal(1),
  aspectRatio: z.enum(['4:5', '1:1', '5:4']),
  background: hex.nullable(),
  items: z.array(placement).max(MAX_LAYERS),
})
const version = z.object({
  meta: z.object({
    title: z.string().max(200).nullable(),
    description: text,
    mood: z.string().max(200).nullable(),
    occasion: z.string().max(200).nullable(),
    seasons: z.array(season).max(4),
    favorite: z.boolean(),
    tagIds: z.array(id).max(100),
  }),
  composition,
  /** When the version was last changed; informational. */
  updatedAt: iso,
  publishedAt: iso.nullable(),
})

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: iso,
  settings: z.object({
    locale: z.string().max(16),
    theme: z.string().max(16),
    borders: z.boolean(),
    cardMode: z.string().max(16),
    columnsPhone: z.number().int().min(1).max(12),
    columnsTablet: z.number().int().min(1).max(12),
    columnsDesktop: z.number().int().min(1).max(12),
    batchSize: z.number().int().min(1).max(500),
  }),
  categories: z.array(
    z.object({ id, seedKey: z.string().max(64).nullable(), label: label.nullable(), rank: z.number().int() }),
  ),
  subcategories: z.array(
    z.object({
      id,
      categoryId: id,
      seedKey: z.string().max(64).nullable(),
      label: label.nullable(),
      rank: z.number().int(),
    }),
  ),
  locations: z.array(z.object({ id, label })),
  colors: z.array(z.object({ id, label, hex: hex.nullable() })),
  tags: z.array(z.object({ id, label })),
  assets: z.array(
    z.object({
      id,
      path: z.string().regex(/^assets\/[A-Za-z0-9_-]{1,64}\.webp$/),
      sha256: sha,
      width: z.number().int().min(1).max(20000),
      height: z.number().int().min(1).max(20000),
      bytes: z.number().int().min(1),
      hasAlpha: z.boolean(),
    }),
  ),
  garments: z.array(
    z.object({
      id,
      name: z.string().max(200).nullable(),
      categoryId: id,
      subcategoryId: id.nullable(),
      assetId: id.nullable(),
      size: z.string().max(100).nullable(),
      brand: z.string().max(200).nullable(),
      locationId: id.nullable(),
      seasons: z.array(season).max(4),
      notes: text,
      favorite: z.boolean(),
      archived: z.boolean(),
      createdAt: iso,
      tagIds: z.array(id).max(100),
      colorIds: z.array(id).max(100),
      palette: z.array(z.enum(PALETTE)).max(14),
    }),
  ),
  outfits: z.array(z.object({ id, published: version.nullable(), draft: version.nullable() })),
})
export type Backup = z.infer<typeof backupSchema>
export type BackupVersion = z.infer<typeof version>

export interface BackupProblem {
  /** Collection or section the problem is in. */
  where: string
  id: string
  code: string
}

/** Cross-reference and composition rules the field schema cannot express. */
export function checkBackup(b: Backup): BackupProblem[] {
  const out: BackupProblem[] = []
  const bad = (where: string, i: string, code: string) => out.push({ where, id: i, code })
  const ids = (where: string, rows: readonly { id: string }[]) => {
    const seen = new Set<string>()
    for (const r of rows) {
      if (seen.has(r.id)) bad(where, r.id, 'duplicate_id')
      seen.add(r.id)
    }
    return seen
  }
  const cats = ids('categories', b.categories)
  const subs = ids('subcategories', b.subcategories)
  const locs = ids('locations', b.locations)
  const cols = ids('colors', b.colors)
  const tags = ids('tags', b.tags)
  const assets = ids('assets', b.assets)
  const garments = ids('garments', b.garments)
  ids('outfits', b.outfits)

  const parentOf = new Map(b.subcategories.map((s) => [s.id, s.categoryId]))
  for (const s of b.subcategories) if (!cats.has(s.categoryId)) bad('subcategories', s.id, 'missing_category')
  for (const a of b.assets) if (a.path !== `assets/${a.id}.webp`) bad('assets', a.id, 'path_mismatch')
  for (const g of b.garments) {
    if (!cats.has(g.categoryId)) bad('garments', g.id, 'missing_category')
    if (g.subcategoryId !== null) {
      if (!subs.has(g.subcategoryId)) bad('garments', g.id, 'missing_subcategory')
      else if (parentOf.get(g.subcategoryId) !== g.categoryId)
        bad('garments', g.id, 'subcategory_parent_mismatch')
    }
    if (g.assetId !== null && !assets.has(g.assetId)) bad('garments', g.id, 'missing_asset')
    if (g.locationId !== null && !locs.has(g.locationId)) bad('garments', g.id, 'missing_location')
    if (g.tagIds.some((t) => !tags.has(t))) bad('garments', g.id, 'missing_tag')
    if (g.colorIds.some((c) => !cols.has(c))) bad('garments', g.id, 'missing_color')
  }
  for (const o of b.outfits) {
    if (!o.published && !o.draft) bad('outfits', o.id, 'no_version')
    for (const [kind, v] of [
      ['published', o.published],
      ['draft', o.draft],
    ] as const) {
      if (!v) continue
      const w = `outfits.${kind}`
      if (v.meta.tagIds.some((t) => !tags.has(t))) bad(w, o.id, 'missing_tag')
      const seen = new Set<string>()
      const z = v.composition.items.map((p) => p.zIndex).sort((p, q) => p - q)
      if (z.some((value, i) => value !== i)) bad(w, o.id, 'stacking_gap')
      for (const p of v.composition.items) {
        if (!garments.has(p.clothingId)) bad(w, o.id, 'missing_garment')
        if (seen.has(p.clothingId)) bad(w, o.id, 'repeated_garment')
        seen.add(p.clothingId)
      }
    }
  }
  return out
}

/**
 * Reads backup.json text. The two header fields are checked before anything else so an unsupported version is refused
 * as such, never as a field error. Throws TransferError with `unsupported_version`, `backup_invalid` or `backup_refs`.
 */
export function parseBackup(text: string): Backup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new TransferError('backup_invalid', 'json')
  }
  const head = raw as { format?: unknown; version?: unknown } | null
  if (!head || typeof head !== 'object' || head.format !== BACKUP_FORMAT)
    throw new TransferError('backup_invalid', 'format')
  if (head.version !== BACKUP_VERSION) throw new TransferError('unsupported_version', String(head.version))
  const parsed = backupSchema.safeParse(raw)
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    throw new TransferError('backup_invalid', first ? `${first.path.join('.')}: ${first.message}` : undefined)
  }
  const problems = checkBackup(parsed.data)
  if (problems.length) {
    const p = problems[0]!
    throw new TransferError('backup_refs', `${p.where}:${p.id}:${p.code}`)
  }
  return parsed.data
}
