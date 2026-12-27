import { parseCsv, splitMulti, TransferError, unescapeCell } from './csv'

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = (typeof SEASONS)[number]
export const MAX_ROWS = 100

const KNOWN = [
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

export interface ManifestRow {
  /** Spreadsheet row number: the header is row 1, the first garment row 2. */
  row: number
  image: string
  name: string
  category: string
  subcategory: string
  seasons: Season[]
  tags: string[]
  size: string
  location: string
  brand: string
  colors: string[]
  notes: string
  favorite: boolean
}
export interface RowIssue {
  row: number
  image: string
  field: string
  code: string
}
export interface Manifest {
  rows: ManifestRow[]
  /** Rows that cannot be imported, with every reason found. */
  issues: RowIssue[]
  unknownHeaders: string[]
}

const norm = (h: string) => h.trim().toLowerCase()

/** Maps a `seasons` cell to the four seasons; `all` stands alone for all four. Returns null for anything else. */
export function parseSeasons(s: string): Season[] | null {
  const parts = splitMulti(s).map((p) => p.toLowerCase())
  if (!parts.length) return []
  if (parts.includes('all')) return parts.length === 1 ? [...SEASONS] : null
  const out: Season[] = []
  for (const p of parts) {
    if (!(SEASONS as readonly string[]).includes(p)) return null
    if (!out.includes(p as Season)) out.push(p as Season)
  }
  return out
}

/** Parses and validates manifest.csv text. Structural problems throw; per-row problems are collected as issues. */
export function parseManifest(text: string): Manifest {
  const table = parseCsv(text)
  const head = table[0]
  if (!head) throw new TransferError('manifest_empty')
  const names = head.map(norm)
  const seen = new Set<string>()
  for (const n of names) {
    if (seen.has(n)) throw new TransferError('duplicate_header', n)
    seen.add(n)
  }
  for (const need of ['image', 'category'])
    if (!seen.has(need)) throw new TransferError('missing_column', need)
  const body = table.slice(1)
  if (!body.length) throw new TransferError('manifest_empty')
  if (body.length > MAX_ROWS) throw new TransferError('too_many_rows', String(body.length))
  const unknownHeaders = names.filter((n) => n !== '' && !(KNOWN as readonly string[]).includes(n))
  const col = (cells: string[], key: string) => {
    const i = names.indexOf(key)
    return i < 0 ? '' : unescapeCell((cells[i] ?? '').trim())
  }

  const rows: ManifestRow[] = []
  const issues: RowIssue[] = []
  body.forEach((cells, i) => {
    const row = i + 2
    const image = col(cells, 'image')
    const bad = (field: string, code: string) => issues.push({ row, image, field, code })
    const category = col(cells, 'category')
    if (!image) bad('image', 'required')
    if (!category) bad('category', 'required')
    const seasons = parseSeasons(col(cells, 'seasons'))
    if (seasons === null) bad('seasons', 'invalid_season')
    const fav = col(cells, 'favorite').toLowerCase()
    if (fav !== '' && fav !== 'true' && fav !== 'false') bad('favorite', 'invalid_favorite')
    if (!image || !category || seasons === null || (fav !== '' && fav !== 'true' && fav !== 'false')) return
    rows.push({
      row,
      image,
      name: col(cells, 'name'),
      category,
      subcategory: col(cells, 'subcategory'),
      seasons,
      tags: splitMulti(col(cells, 'tags')),
      size: col(cells, 'size'),
      location: col(cells, 'location'),
      brand: col(cells, 'brand'),
      colors: splitMulti(col(cells, 'colors')),
      notes: col(cells, 'notes'),
      favorite: fav === 'true',
    })
  })
  return { rows, issues, unknownHeaders }
}
