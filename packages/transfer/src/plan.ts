import { TransferError, toCsv } from './csv'
import { type Catalog, type Need, needKey, normLabel, resolveRow, type Resolved } from './match'
import { type Manifest, type ManifestRow, parseManifest } from './manifest'
import {
  DEFAULT_LIMITS,
  type ImageFormat,
  foldKey,
  readEntry,
  scanZip,
  sniffForbidden,
  sniffImage,
  type ZipEntry,
  type ZipLimits,
} from './zip'

export type DuplicateReason = 'repeated_file' | 'same_in_batch' | 'in_wardrobe'
export interface PlanRow {
  manifest: ManifestRow
  /** Archive path of the image, null when it could not be resolved. */
  entry: string | null
  bytes: number
  format: ImageFormat | null
  sourceHash: string | null
  resolved: Resolved
  /** Reasons this row cannot be imported at all. */
  issues: { field: string; code: string }[]
  duplicate: DuplicateReason | null
}
export interface PlanNeed extends Need {
  key: string
  rows: number[]
}
export interface Plan {
  rows: PlanRow[]
  /** Rows that were not even valid enough to appear in `rows`. */
  invalid: Manifest['issues']
  needs: PlanNeed[]
  warnings: { code: string; detail: string }[]
}

export const sha256Hex = async (b: Uint8Array): Promise<string> => {
  const d = await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>)
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('')
}

export interface OpenedZip {
  plan: Plan
  entries: ZipEntry[]
}

/** Dry run: reads the archive and the manifest and decides, per row, whether it can be imported and what it needs. Writes nothing. */
export async function planImport(
  zip: Uint8Array,
  catalog: Catalog,
  limits: ZipLimits = DEFAULT_LIMITS,
): Promise<OpenedZip> {
  const entries = scanZip(zip, limits)
  const man = entries.find((e) => e.path.toLowerCase() === 'manifest.csv')
  if (!man) throw new TransferError('manifest_missing')
  const manifest = parseManifest(new TextDecoder('utf-8').decode(readEntry(zip, man, limits.manifestBytes)))
  const warnings: Plan['warnings'] = manifest.unknownHeaders.map((h) => ({
    code: 'unknown_header',
    detail: h,
  }))

  // scanZip already refused names that collide after normalization and case folding, so a folded path is unique
  const byFold = new Map(entries.filter((e) => e !== man).map((e) => [foldKey(e.path), e]))
  const referenced = new Set<ZipEntry>()
  const hashed = new Map<ZipEntry, { hash: string; format: ImageFormat | null }>()
  let budget = limits.totalBytes
  const rows: PlanRow[] = []
  const firstByPath = new Map<string, number>()
  const firstByHash = new Map<string, number>()

  for (const m of manifest.rows) {
    const resolved = resolveRow(m, catalog)
    const issues = [...resolved.errors]
    let entry: ZipEntry | null = null
    let ref = m.image
    try {
      ref = ref.normalize('NFC').replace(/^\.\//, '')
      if (
        ref.includes('\\') ||
        ref.startsWith('/') ||
        /^[a-zA-Z]:/.test(ref) ||
        ref.split('/').includes('..')
      )
        throw new TransferError('unsafe_path')
      entry = byFold.get(foldKey(ref)) ?? null
      if (!entry) issues.push({ field: 'image', code: 'image_missing' })
    } catch {
      issues.push({ field: 'image', code: 'unsafe_image_path' })
    }
    let hash: string | null = null
    let format: ImageFormat | null = null
    if (entry) {
      referenced.add(entry)
      let h = hashed.get(entry)
      if (!h) {
        budget -= entry.size
        if (budget < 0) throw new TransferError('archive_too_large')
        const bytes = readEntry(zip, entry, limits.fileBytes)
        const bad = sniffForbidden(bytes)
        if (bad) throw new TransferError(bad, entry.path)
        h = { hash: await sha256Hex(bytes), format: sniffImage(bytes) }
        hashed.set(entry, h)
      }
      hash = h.hash
      format = h.format
      if (!format) issues.push({ field: 'image', code: 'unsupported_image' })
    }
    let duplicate: DuplicateReason | null = null
    if (entry && firstByPath.has(entry.path)) duplicate = 'repeated_file'
    else if (entry) firstByPath.set(entry.path, m.row)
    if (!duplicate && hash && firstByHash.has(hash)) duplicate = 'same_in_batch'
    else if (hash && !firstByHash.has(hash)) firstByHash.set(hash, m.row)
    rows.push({
      manifest: m,
      entry: entry?.path ?? null,
      bytes: entry?.size ?? 0,
      format,
      sourceHash: hash,
      resolved,
      issues,
      duplicate,
    })
  }

  for (const e of entries) {
    if (e !== man && !referenced.has(e)) warnings.push({ code: 'unreferenced_image', detail: e.path })
  }

  const needs = new Map<string, PlanNeed>()
  for (const r of rows) {
    if (r.issues.length) continue
    for (const n of r.resolved.needs) {
      const key = needKey(n)
      const cur = needs.get(key)
      if (cur) cur.rows.push(r.manifest.row)
      else needs.set(key, { ...n, key, rows: [r.manifest.row] })
    }
  }
  return { plan: { rows, invalid: manifest.issues, needs: [...needs.values()], warnings }, entries }
}

/** Reads one image for the commit; the same limits apply as in the dry run. */
export const extractImage = (
  zip: Uint8Array,
  entries: readonly ZipEntry[],
  path: string,
  max = DEFAULT_LIMITS.fileBytes,
) => {
  const e = entries.find((x) => x.path === path)
  if (!e) throw new TransferError('image_missing', path)
  return readEntry(zip, e, max)
}

const MESSAGES: Record<string, string> = {
  required: 'A required value is empty.',
  invalid_season: 'Seasons must be spring, summer, autumn, winter or all on its own.',
  invalid_favorite: 'Favorite must be true or false.',
  image_missing: 'The image file is not in the archive.',
  unsafe_image_path: 'The image path is not allowed.',
  unsupported_image: 'The file is not a supported picture.',
  ambiguous_label: 'More than one existing entry has this name.',
  declined: 'A new label this row needs was not approved.',
  skipped_duplicate: 'A duplicate of an earlier image was skipped.',
  item_limit: 'The item limit was reached.',
  global_limit: 'The shared capacity of the service is used up for now.',
  rate_limited: 'Too many requests. Try again in a moment.',
  network: 'The connection was lost. Try this row again.',
  invalid_image: 'The server did not accept the optimized image.',
  payload_too_large: 'The optimized image is too large.',
  invalid_category: 'The category no longer exists.',
  byte_limit: 'The storage limit was reached.',
  too_large: 'The image file is too large.',
  undecodable: 'The image could not be read.',
  empty_image: 'The image has no visible content.',
  too_complex: 'The image is too complex to process.',
  upload_failed: 'The upload failed. Try this row again.',
  details_failed: 'The item was added but its details could not be saved. Try this row again.',
}
export const messageFor = (code: string): string => MESSAGES[code] ?? 'The row could not be imported.'

export interface ErrorLine {
  row: number
  image: string
  field: string
  code: string
}
/** `row,image,field,code,message`: no secrets, no identifiers, formula-safe. */
export const errorsCsv = (lines: readonly ErrorLine[]): string =>
  toCsv([
    ['row', 'image', 'field', 'code', 'message'],
    ...lines.map((l) => [String(l.row), l.image, l.field, l.code, messageFor(l.code)]),
  ])

export { normLabel }
