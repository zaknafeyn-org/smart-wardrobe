import { TransferError } from './csv'
import { type Backup, parseBackup } from './backup-schema'
import { sha256Hex } from './plan'
import { DEFAULT_LIMITS, foldKey, readEntry, scanZip, sniffImage, type ZipEntry, type ZipLimits } from './zip'

/** The largest backup.json read: 20 MiB holds thousands of outfits with every placement. */
const BACKUP_JSON_MAX = 20 * 1024 * 1024
/** What each restored asset may inflate to; the same cap as an uploaded picture. */
const ASSET_MAX = 20 * 1024 * 1024

export interface OpenedBackup {
  backup: Backup
  /** SHA-256 of backup.json: names the restore job, so the same file resumes the same job. */
  hash: string
  entries: ZipEntry[]
}

/**
 * Reads a backup ZIP without writing anything. Refuses, before any record changes: an unsafe archive, a missing or
 * unparseable backup.json, an unsupported version, a reference that points nowhere, a missing asset file, and a
 * backup.json that does not match checksums.txt.
 */
export async function openBackup(zip: Uint8Array, limits: ZipLimits = DEFAULT_LIMITS): Promise<OpenedBackup> {
  const entries = scanZip(zip, limits)
  const find = (name: string) => entries.find((e) => foldKey(e.path) === name)
  const json = find('backup.json')
  if (!json) throw new TransferError('backup_missing')
  const bytes = readEntry(zip, json, BACKUP_JSON_MAX)
  const backup = parseBackup(new TextDecoder('utf-8').decode(bytes))
  const hash = await sha256Hex(bytes)
  const sums = find('checksums.txt')
  if (sums) {
    const lines = new TextDecoder('utf-8').decode(readEntry(zip, sums, limits.manifestBytes)).split('\n')
    const line = lines.find((l) => l.slice(66).trim() === 'backup.json')
    if (line && line.slice(0, 64) !== hash) throw new TransferError('checksum_mismatch', 'backup.json')
  }
  for (const a of backup.assets)
    if (!find(a.path.toLowerCase())) throw new TransferError('asset_missing', a.path)
  return { backup, hash, entries }
}

/** One asset's bytes, proven to be the file the backup describes (hash, size and WebP signature) before it is used. */
export async function extractAsset(
  zip: Uint8Array,
  entries: ZipEntry[],
  asset: Backup['assets'][number],
): Promise<Uint8Array> {
  const e = entries.find((x) => foldKey(x.path) === asset.path.toLowerCase())
  if (!e) throw new TransferError('asset_missing', asset.path)
  const bytes = readEntry(zip, e, ASSET_MAX)
  if (sniffImage(bytes) !== 'webp') throw new TransferError('unexpected_format', asset.path)
  if (bytes.length !== asset.bytes || (await sha256Hex(bytes)) !== asset.sha256)
    throw new TransferError('checksum_mismatch', asset.path)
  return bytes
}

// ------------------------------------------------------------------ dictionaries

export type DictKind = 'category' | 'subcategory' | 'tag' | 'location' | 'color'
export interface Existing {
  categories: {
    id: string
    seedKey: string | null
    label: string | null
    names: string[]
    children: { id: string; seedKey: string | null; label: string | null; names: string[] }[]
  }[]
  tags: { id: string; label: string }[]
  locations: { id: string; label: string }[]
  colors: { id: string; label: string }[]
}
export interface DictEntry {
  kind: DictKind
  local: string
  parent: string | null
  /** The name the restored entry would carry. */
  label: string
  hex: string | null
  /** The entry this account already has under that name, if any. Null means it will be created. */
  existing: string | null
}
export const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

/** Names of a backup category or subcategory: its own label, or the canonical name of its seed. */
const nameOf = (x: { seedKey: string | null; label: string | null }, seedName: (k: string) => string) =>
  x.label ?? seedName(x.seedKey ?? '')

/**
 * Compares the backup's dictionaries with what the account has. Seeded categories match by seed; every other entry
 * matches by normalized name. `existing` is only an offer: the member decides whether to use it.
 */
export function planDictionaries(b: Backup, have: Existing, seedName: (k: string) => string): DictEntry[] {
  const out: DictEntry[] = []
  for (const c of b.categories) {
    const label = nameOf(c, seedName)
    const hit = have.categories.find(
      (x) => (c.seedKey && x.seedKey === c.seedKey) || x.names.some((n) => norm(n) === norm(label)),
    )
    out.push({ kind: 'category', local: c.id, parent: null, label, hex: null, existing: hit?.id ?? null })
  }
  for (const s of b.subcategories) {
    const label = nameOf(s, seedName)
    const parent = out.find((x) => x.kind === 'category' && x.local === s.categoryId)
    const kids = have.categories.find((x) => x.id === parent?.existing)?.children ?? []
    const hit = kids.find(
      (x) => (s.seedKey && x.seedKey === s.seedKey) || x.names.some((n) => norm(n) === norm(label)),
    )
    out.push({
      kind: 'subcategory',
      local: s.id,
      parent: s.categoryId,
      label,
      hex: null,
      existing: hit?.id ?? null,
    })
  }
  const flat = (
    kind: DictKind,
    list: { id: string; label: string; hex?: string | null }[],
    mine: { id: string; label: string }[],
  ) => {
    for (const x of list)
      out.push({
        kind,
        local: x.id,
        parent: null,
        label: x.label,
        hex: x.hex ?? null,
        existing: mine.find((m) => norm(m.label) === norm(x.label))?.id ?? null,
      })
  }
  flat('tag', b.tags, have.tags)
  flat('location', b.locations, have.locations)
  flat('color', b.colors, have.colors)
  return out
}

/** How a dictionary entry that the account already has is handled: reuse that entry, or add the backup's under a new name. */
export type Choice = 'use' | 'rename'
export const RESTORED_SUFFIX = ' (restored)'
const PLURAL: Record<DictKind, string> = {
  category: 'categories',
  subcategory: 'subcategories',
  tag: 'tags',
  location: 'locations',
  color: 'colors',
}

/**
 * The document for restore_dictionaries. A subcategory under a reused category that has no counterpart is created under that
 * category. A subcategory whose parent would be created is created with it.
 */
export function dictionaryDoc(
  entries: DictEntry[],
  choices: Record<string, Choice>,
  taken: Record<DictKind, Set<string>>,
) {
  const doc: Record<string, unknown[]> = {
    categories: [],
    subcategories: [],
    tags: [],
    locations: [],
    colors: [],
  }
  const key = (k: DictKind) => PLURAL[k]
  const reused = (e: DictEntry) => e.existing !== null && (choices[`${e.kind}:${e.local}`] ?? 'use') === 'use'
  const parentReused = (e: DictEntry) => {
    const p = entries.find((x) => x.kind === 'category' && x.local === e.parent)
    return p !== undefined && reused(p)
  }
  for (const e of entries) {
    // a subcategory can only be reused inside a category that is itself reused
    const use = reused(e) && (e.kind !== 'subcategory' || parentReused(e))
    const row: Record<string, unknown> = { local: e.local }
    if (use) row.mapTo = e.existing
    else {
      let label =
        e.existing === null || (e.kind === 'subcategory' && !parentReused(e))
          ? e.label
          : `${e.label}${RESTORED_SUFFIX}`
      const have = taken[e.kind]
      for (let n = 2; have.has(norm(label)); n++) label = `${e.label}${RESTORED_SUFFIX} ${n}`
      have.add(norm(label))
      row.label = label.slice(0, e.kind === 'tag' || e.kind === 'color' ? 40 : 60)
    }
    if (e.parent) row.parent = e.parent
    if (e.hex) row.hex = e.hex
    doc[key(e.kind)]!.push(row)
  }
  return doc
}

// ------------------------------------------------------------------ garments and outfits

export const garmentDoc = (g: Backup['garments'][number]) => ({
  name: g.name,
  categoryId: g.categoryId,
  subcategoryId: g.subcategoryId,
  size: g.size,
  brand: g.brand,
  notes: g.notes,
  locationId: g.locationId,
  seasons: g.seasons,
  favorite: g.favorite,
  archived: g.archived,
  tagIds: g.tagIds,
  colorIds: g.colorIds,
  palette: g.palette,
})
export const outfitDoc = (o: Backup['outfits'][number]) => ({
  published: o.published && {
    meta: o.published.meta,
    composition: o.published.composition,
    publishedAt: o.published.publishedAt,
  },
  draft: o.draft && { meta: o.draft.meta, composition: o.draft.composition },
})

export interface RestoreCounts {
  /** Garments that will be created: they have a picture. */
  garments: number
  archived: number
  /** Garments with no picture in the backup; they cannot be uploaded. */
  withoutPicture: number
  outfits: number
  /** Outfits that use a garment that cannot be restored; they are skipped whole. */
  blockedOutfits: number
  publishedOutfits: number
  bytes: number
}

/** What a restore will do, before it does anything: what is restorable, what is skipped and why, and what it will cost. */
export function planRestore(
  b: Backup,
): RestoreCounts & { skipGarments: Set<string>; skipOutfits: Set<string> } {
  const skipGarments = new Set(b.garments.filter((g) => g.assetId === null).map((g) => g.id))
  const skipOutfits = new Set(
    b.outfits
      .filter((o) =>
        [o.published, o.draft].some((v) => v?.composition.items.some((p) => skipGarments.has(p.clothingId))),
      )
      .map((o) => o.id),
  )
  const used = new Set(b.garments.filter((g) => g.assetId !== null).map((g) => g.assetId))
  const ok = b.outfits.filter((o) => !skipOutfits.has(o.id))
  return {
    garments: b.garments.length - skipGarments.size,
    archived: b.garments.filter((g) => g.archived && !skipGarments.has(g.id)).length,
    withoutPicture: skipGarments.size,
    outfits: ok.length,
    blockedOutfits: skipOutfits.size,
    publishedOutfits: ok.filter((o) => o.published).length,
    bytes: b.assets.filter((a) => used.has(a.id)).reduce((s, a) => s + a.bytes, 0),
    skipGarments,
    skipOutfits,
  }
}

export interface Room {
  itemsLeft: number
  bytesLeft: number
  outfitsLeft: number
}
/** The whole graph is checked against the account's room before the first record is written. Returns what is short, if anything. */
export function shortfall(c: RestoreCounts, room: Room): ('items' | 'bytes' | 'outfits')[] {
  const out: ('items' | 'bytes' | 'outfits')[] = []
  if (c.garments > room.itemsLeft) out.push('items')
  // the thumbnail the device makes is small; leave a tenth of headroom over the main pictures
  if (c.bytes * 1.1 > room.bytesLeft) out.push('bytes')
  if (c.publishedOutfits > room.outfitsLeft || c.outfits > room.outfitsLeft) out.push('outfits')
  return out
}

/** Deterministic key for one garment's upload: the same job and asset always give the same key, so a retry replays. */
export async function restoreKey(job: string, assetId: string): Promise<string> {
  const d = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`restore|${job}|${assetId}`)),
  )
  d[6] = ((d[6] ?? 0) & 0x0f) | 0x40
  d[8] = ((d[8] ?? 0) & 0x3f) | 0x80
  const h = Array.from(d.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`
}

export type RestorePlan = ReturnType<typeof planRestore>
