import { describe, expect, it } from 'vitest'
import { checkBackup, parseBackup, type Backup } from './backup-schema'

const base = (): Backup => ({
  format: 'smart-wardrobe',
  version: 1,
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
  categories: [{ id: 'c1', seedKey: 'tops', label: null, rank: 0 }],
  subcategories: [{ id: 's1', categoryId: 'c1', seedKey: null, label: 'Shirts', rank: 0 }],
  locations: [{ id: 'l1', label: 'Home' }],
  colors: [{ id: 'k1', label: 'Teal', hex: null }],
  tags: [{ id: 't1', label: 'x' }],
  assets: [
    {
      id: 'a1',
      path: 'assets/a1.webp',
      sha256: 'b'.repeat(64),
      width: 10,
      height: 10,
      bytes: 5,
      hasAlpha: false,
    },
  ],
  garments: [
    {
      id: 'g1',
      name: 'A',
      categoryId: 'c1',
      subcategoryId: 's1',
      assetId: 'a1',
      size: null,
      brand: null,
      locationId: 'l1',
      seasons: [],
      notes: null,
      favorite: false,
      archived: false,
      createdAt: '2026-01-01T00:00:00Z',
      tagIds: ['t1'],
      colorIds: ['k1'],
      palette: [],
    },
  ],
  outfits: [
    {
      id: 'o1',
      draft: null,
      published: {
        meta: {
          title: null,
          description: null,
          mood: null,
          occasion: null,
          seasons: [],
          favorite: false,
          tagIds: ['t1'],
        },
        composition: {
          schemaVersion: 1,
          aspectRatio: '1:1',
          background: null,
          items: [
            {
              clothingId: 'g1',
              centerX: 0.5,
              centerY: 0.5,
              width: 0.3,
              height: 0.3,
              rotation: 0,
              flipX: false,
              zIndex: 0,
            },
          ],
        },
        updatedAt: '2026-01-01T00:00:00Z',
        publishedAt: '2026-01-01T00:00:00Z',
      },
    },
  ],
})
const json = (b: unknown) => JSON.stringify(b)
const code = (f: () => unknown): string => {
  try {
    f()
  } catch (e) {
    return `${(e as { code: string }).code}:${(e as { detail?: string }).detail ?? ''}`
  }
  return 'no error'
}

describe('parseBackup', () => {
  it('accepts a valid file', () => {
    expect(parseBackup(json(base()))).toEqual(base())
    expect(checkBackup(base())).toEqual([])
  })
  it('refuses an unsupported version before looking at anything else', () => {
    expect(code(() => parseBackup(json({ format: 'smart-wardrobe', version: 2, garbage: true })))).toBe(
      'unsupported_version:2',
    )
    expect(code(() => parseBackup(json({ format: 'smart-wardrobe' })))).toBe('unsupported_version:undefined')
  })
  it('refuses other formats and non-JSON', () => {
    expect(code(() => parseBackup('{'))).toBe('backup_invalid:json')
    expect(code(() => parseBackup('null'))).toBe('backup_invalid:format')
    expect(code(() => parseBackup(json({ format: 'other', version: 1 })))).toBe('backup_invalid:format')
  })
  it('refuses field errors with the path', () => {
    const b = base()
    b.assets[0]!.sha256 = 'nothex'
    expect(code(() => parseBackup(json(b)))).toMatch(/^backup_invalid:assets\.0\.sha256/)
    const noList = { ...base(), garments: undefined }
    expect(code(() => parseBackup(json(noList)))).toMatch(/^backup_invalid:garments/)
    expect(code(() => parseBackup(json({ format: 'smart-wardrobe', version: 1, exportedAt: 'x' })))).toMatch(
      /^backup_invalid:/,
    )
  })
  it('refuses a composition outside the frame, with a gap in the stacking or over the layer cap', () => {
    const edit = (f: (b: Backup) => void) => {
      const b = base()
      f(b)
      return b
    }
    const item = () => base().outfits[0]!.published!.composition.items[0]!
    expect(
      code(() =>
        parseBackup(json(edit((b) => (b.outfits[0]!.published!.composition.items[0]!.centerX = 1.2)))),
      ),
    ).toMatch(/^backup_invalid:/)
    expect(
      code(() => parseBackup(json(edit((b) => (b.outfits[0]!.published!.composition.items[0]!.width = 0))))),
    ).toMatch(/^backup_invalid:/)
    expect(
      code(() => parseBackup(json(edit((b) => (b.outfits[0]!.published!.composition.items[0]!.zIndex = 2))))),
    ).toBe('backup_refs:outfits.published:o1:stacking_gap')
    expect(
      code(() =>
        parseBackup(
          json(
            edit(
              (b) =>
                (b.outfits[0]!.published!.composition.items = Array.from({ length: 31 }, (_, i) => ({
                  ...item(),
                  zIndex: i,
                  clothingId: 'g1',
                }))),
            ),
          ),
        ),
      ),
    ).toMatch(/^backup_invalid:/)
  })
  it.each([
    ['duplicate ids', (b: Backup) => b.tags.push({ id: 't1', label: 'y' }), 'tags:t1:duplicate_id'],
    [
      'a subcategory under a missing category',
      (b: Backup) => (b.subcategories[0]!.categoryId = 'zz'),
      'subcategories:s1:missing_category',
    ],
    [
      'an asset path that does not match its id',
      (b: Backup) => (b.assets[0]!.path = 'assets/other.webp'),
      'assets:a1:path_mismatch',
    ],
    [
      'a garment with a missing category',
      (b: Backup) => (b.garments[0]!.categoryId = 'zz'),
      'garments:g1:missing_category',
    ],
    [
      'a garment with a missing subcategory',
      (b: Backup) => (b.garments[0]!.subcategoryId = 'zz'),
      'garments:g1:missing_subcategory',
    ],
    [
      'a subcategory of another category',
      (b: Backup) => {
        b.categories.push({ id: 'c2', seedKey: null, label: 'B', rank: 1 })
        b.garments[0]!.categoryId = 'c2'
      },
      'garments:g1:subcategory_parent_mismatch',
    ],
    [
      'a garment with a missing asset',
      (b: Backup) => (b.garments[0]!.assetId = 'zz'),
      'garments:g1:missing_asset',
    ],
    [
      'a garment with a missing location',
      (b: Backup) => (b.garments[0]!.locationId = 'zz'),
      'garments:g1:missing_location',
    ],
    [
      'a garment with a missing tag',
      (b: Backup) => (b.garments[0]!.tagIds = ['zz']),
      'garments:g1:missing_tag',
    ],
    [
      'a garment with a missing color',
      (b: Backup) => (b.garments[0]!.colorIds = ['zz']),
      'garments:g1:missing_color',
    ],
    [
      'an outfit without versions',
      (b: Backup) => {
        b.outfits[0]!.published = null
      },
      'outfits:o1:no_version',
    ],
    [
      'an outfit tag that is missing',
      (b: Backup) => (b.outfits[0]!.published!.meta.tagIds = ['zz']),
      'outfits.published:o1:missing_tag',
    ],
    [
      'a layer on a garment that is missing',
      (b: Backup) => (b.outfits[0]!.published!.composition.items[0]!.clothingId = 'zz'),
      'outfits.published:o1:missing_garment',
    ],
    [
      'the same garment placed twice',
      (b: Backup) =>
        b.outfits[0]!.published!.composition.items.push({
          ...b.outfits[0]!.published!.composition.items[0]!,
          zIndex: 1,
        }),
      'outfits.published:o1:repeated_garment',
    ],
  ])('refuses %s', (_n, f, expected) => {
    const b = base()
    f(b)
    expect(code(() => parseBackup(json(b)))).toBe(`backup_refs:${expected}`)
  })
  it('checks drafts the same way', () => {
    const b = base()
    b.outfits[0]!.draft = structuredClone(b.outfits[0]!.published)
    b.outfits[0]!.draft!.composition.items[0]!.clothingId = 'zz'
    expect(code(() => parseBackup(json(b)))).toBe('backup_refs:outfits.draft:o1:missing_garment')
  })
  it('refuses a dated field that is not a date', () => {
    const b = base()
    b.exportedAt = 'yesterday'
    expect(code(() => parseBackup(json(b)))).toMatch(/^backup_invalid:exportedAt/)
  })
})
