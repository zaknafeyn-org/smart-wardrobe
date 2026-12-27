import { describe, expect, it } from 'vitest'
import { unzipSync } from 'fflate'
import { parseManifest } from './manifest'
import {
  buildBackup,
  buildZip,
  checksums,
  garmentZips,
  outfitZip,
  seasonsCell,
  slug,
  uniqueName,
  type BackupSource,
  type ExportGarment,
  type VersionSource,
} from './export'
import { parseBackup } from './backup-schema'
import { parseCsv } from './csv'
import { scanZip } from './zip'

const img = (n: number) => new Uint8Array([0x52, 0x49, 0x46, 0x46, n])
const garment = (o: Partial<ExportGarment> = {}): ExportGarment => ({
  name: 'White shirt',
  category: 'Tops',
  subcategory: 'Shirts',
  seasons: ['spring', 'summer'],
  tags: ['office', 'casual'],
  size: 'M',
  location: 'Home',
  brand: 'Zara',
  colors: ['white'],
  notes: 'Light, cotton',
  favorite: true,
  image: img(1),
  ...o,
})

describe('names', () => {
  it('makes portable stems and unique names', () => {
    expect(slug('Élégante Robe — été!')).toBe('elegante-robe-ete')
    expect(slug('Куртка')).toBe('item')
    expect(slug('x'.repeat(100)).length).toBe(40)
    expect(slug('---')).toBe('item')
    const t = new Set<string>()
    expect([uniqueName('a', 'webp', t), uniqueName('a', 'webp', t), uniqueName('A', 'webp', t)]).toEqual([
      'a.webp',
      'a-2.webp',
      'A-3.webp',
    ])
  })
  it('writes seasons as all, or in canonical order', () => {
    expect(seasonsCell(['winter', 'spring', 'autumn', 'summer'])).toBe('all')
    expect(seasonsCell(['winter', 'spring'])).toBe('spring|winter')
    expect(seasonsCell([])).toBe('')
  })
})

describe('garment export', () => {
  it('round-trips through the importer, including values that start with formula characters', () => {
    const awkward = garment({
      name: '=HYPERLINK("x")',
      notes: '\'quoted, "and" more\nlines',
      tags: ['a|b', '100%', '-dash'],
      size: '007',
      brand: '@brand',
      colors: ['white', 'Teal|dark'],
      favorite: false,
      seasons: ['winter', 'spring', 'autumn', 'summer'],
    })
    const [z] = garmentZips([garment(), awkward])
    const manifest = new TextDecoder().decode(z!.files[0]!.bytes)
    const back = parseManifest(manifest)
    expect(back.issues).toEqual([])
    expect(back.rows).toHaveLength(2)
    expect(back.rows[0]).toMatchObject({
      name: 'White shirt',
      category: 'Tops',
      subcategory: 'Shirts',
      seasons: ['spring', 'summer'],
      favorite: true,
      notes: 'Light, cotton',
    })
    expect(back.rows[1]).toMatchObject({
      name: '=HYPERLINK("x")',
      notes: '\'quoted, "and" more\nlines',
      tags: ['a|b', '100%', '-dash'],
      size: '007',
      brand: '@brand',
      colors: ['white', 'Teal|dark'],
      favorite: false,
      seasons: ['spring', 'summer', 'autumn', 'winter'],
    })
    // dangerous cells are stored with a leading apostrophe in the file itself
    expect(manifest).toContain("'=HYPERLINK")
    expect(manifest).toContain("'@brand")
  })
  it('splits into numbered groups of 100, each a complete importable archive', () => {
    const all = Array.from({ length: 250 }, (_, i) => garment({ name: `Item ${i}`, image: img(i % 250) }))
    const zips = garmentZips(all)
    expect(zips.map((z) => z.name)).toEqual([
      'smart-wardrobe-garments-1-of-3.zip',
      'smart-wardrobe-garments-2-of-3.zip',
      'smart-wardrobe-garments-3-of-3.zip',
    ])
    expect(zips.map((z) => z.files.length - 1)).toEqual([100, 100, 50])
    for (const z of zips) {
      const bytes = buildZip(z.files)
      const entries = scanZip(bytes) // passes the importer's own safety policy
      expect(entries.length).toBe(z.files.length)
      const m = parseManifest(new TextDecoder().decode(unzipSync(bytes)['manifest.csv']))
      expect(m.issues).toEqual([])
      expect(m.rows.every((r) => entries.some((e) => e.path === r.image))).toBe(true)
    }
    expect(garmentZips([])).toEqual([])
  })
  it('gives garments with the same name different files', () => {
    const [z] = garmentZips([garment({ image: img(1) }), garment({ image: img(2) })])
    expect(z!.files.map((f) => f.path)).toEqual([
      'manifest.csv',
      'images/white-shirt.webp',
      'images/white-shirt-2.webp',
    ])
  })
  it('names an unnamed garment after its category and writes blanks for missing fields', () => {
    const [z] = garmentZips([
      garment({
        name: null,
        subcategory: null,
        size: null,
        location: null,
        brand: null,
        notes: null,
        tags: [],
        colors: [],
        seasons: [],
      }),
    ])
    expect(z!.files[1]!.path).toBe('images/tops.webp')
    const row = parseCsv(new TextDecoder().decode(z!.files[0]!.bytes))[1]
    expect(row).toEqual(['images/tops.webp', '', 'Tops', '', '', '', '', '', '', '', '', 'true'])
  })
})

describe('outfit export', () => {
  it('lists published pictures with collision-safe names and marks outdated ones', () => {
    const z = outfitZip([
      {
        title: 'Summer',
        description: null,
        mood: 'calm',
        occasion: null,
        seasons: ['summer'],
        favorite: false,
        tags: ['a'],
        publishedAt: '2026-01-02T03:04:05Z',
        outdated: false,
        image: img(1),
      },
      {
        title: 'Summer',
        description: 'x',
        mood: null,
        occasion: 'work',
        seasons: [],
        favorite: true,
        tags: [],
        publishedAt: null,
        outdated: true,
        image: img(2),
      },
      {
        title: null,
        description: null,
        mood: null,
        occasion: null,
        seasons: [],
        favorite: false,
        tags: [],
        publishedAt: null,
        outdated: false,
        image: img(3),
      },
    ])
    expect(z.name).toBe('smart-wardrobe-outfits.zip')
    expect(z.files.map((f) => f.path)).toEqual([
      'manifest.csv',
      'outfits/summer.webp',
      'outfits/summer-2.webp',
      'outfits/outfit.webp',
    ])
    const t = parseCsv(new TextDecoder().decode(z.files[0]!.bytes))
    expect(t[0]).toEqual([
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
    ])
    expect(t[1]![9]).toBe('false')
    expect(t[2]![9]).toBe('true')
    expect(t[2]![6]).toBe('true')
  })
})

describe('zip writing', () => {
  it('refuses paths that could escape and repeated paths', () => {
    for (const path of ['/a', '../a', 'a/../b', 'a\\b'])
      expect(() => buildZip([{ path, bytes: img(1) }])).toThrowError('unsafe_path')
    expect(() =>
      buildZip([
        { path: 'a', bytes: img(1) },
        { path: 'a', bytes: img(2) },
      ]),
    ).toThrowError('unsafe_path')
  })
  it('formats checksums like sha256sum', () => {
    expect(checksums([{ path: 'a', sha256: 'f'.repeat(64) }])).toBe(`${'f'.repeat(64)}  a\n`)
  })
})

const ver = (clothing: string[], o: Partial<VersionSource['meta']> = {}): VersionSource => ({
  meta: {
    title: 'Look',
    description: null,
    mood: null,
    occasion: null,
    seasons: ['summer'],
    favorite: false,
    tagIds: ['tag-real-1'],
    ...o,
  },
  composition: {
    schemaVersion: 1,
    aspectRatio: '4:5',
    background: '#ffffff',
    items: clothing.map((c, i) => ({
      clothingId: c,
      centerX: 0.5,
      centerY: 0.5,
      width: 0.4,
      height: 0.4,
      rotation: 3,
      flipX: i === 1,
      zIndex: i,
    })),
  },
  updatedAt: '2026-02-01T00:00:00Z',
  publishedAt: null,
})
const source = (): BackupSource => ({
  exportedAt: '2026-12-27T10:00:00Z',
  settings: {
    locale: 'en',
    theme: 'system',
    borders: true,
    cardMode: 'image',
    columnsPhone: 2,
    columnsTablet: 3,
    columnsDesktop: 4,
    batchSize: 25,
  },
  categories: [{ id: 'cat-real-1', seedKey: 'tops', label: null, rank: 0 }],
  subcategories: [{ id: 'sub-real-1', parentId: 'cat-real-1', seedKey: 'shirts', label: null, rank: 0 }],
  locations: [{ id: 'loc-real-1', label: 'Home' }],
  colors: [{ id: 'col-real-1', label: 'Teal', hex: '#008080' }],
  tags: [{ id: 'tag-real-1', label: 'office' }],
  assets: [
    { id: 'asset-real-1', width: 400, height: 500, bytes: 1234, hasAlpha: true, sha256: 'a'.repeat(64) },
  ],
  garments: [
    {
      id: 'garment-real-1',
      name: 'Shirt',
      categoryId: 'cat-real-1',
      subcategoryId: 'sub-real-1',
      assetId: 'asset-real-1',
      size: 'M',
      brand: null,
      locationId: 'loc-real-1',
      seasons: ['summer'],
      notes: null,
      favorite: false,
      archived: false,
      createdAt: '2026-01-01T00:00:00Z',
      tagIds: ['tag-real-1'],
      colorIds: ['col-real-1'],
      palette: ['white'],
    },
    {
      id: 'garment-real-2',
      name: 'Old coat',
      categoryId: 'cat-real-1',
      subcategoryId: null,
      assetId: null,
      size: null,
      brand: null,
      locationId: null,
      seasons: [],
      notes: null,
      favorite: true,
      archived: true,
      createdAt: '2026-01-02T00:00:00Z',
      tagIds: [],
      colorIds: [],
      palette: [],
    },
  ],
  outfits: [
    {
      id: 'outfit-real-1',
      published: ver(['garment-real-1', 'garment-real-2']),
      draft: ver(['garment-real-2']),
    },
  ],
})

describe('buildBackup', () => {
  it('builds a valid v1 file that says nothing about the account and keeps archived references', () => {
    const b = buildBackup(source())
    const text = JSON.stringify(b)
    expect(text).not.toMatch(/real/)
    expect(b.format).toBe('smart-wardrobe')
    expect(b.version).toBe(1)
    expect(b.garments.map((g) => [g.id, g.archived])).toEqual([
      ['g1', false],
      ['g2', true],
    ])
    expect(b.outfits[0]!.published!.composition.items.map((p) => p.clothingId)).toEqual(['g1', 'g2'])
    expect(b.assets[0]).toMatchObject({ id: 'a1', path: 'assets/a1.webp' })
    expect(parseBackup(text)).toEqual(b)
  })
  it('refuses to build a file that points at something it does not contain', () => {
    const s = source()
    s.garments[0]!.categoryId = 'cat-unknown'
    expect(() => buildBackup(s)).toThrowError('backup_refs')
    const bad = source()
    bad.settings.batchSize = 0
    expect(() => buildBackup(bad)).toThrowError('backup_invalid')
  })
})
