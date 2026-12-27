import { describe, expect, it } from 'vitest'
import type { Item, WardrobeData } from '@smart-wardrobe/database'
import { buildBackup } from '@smart-wardrobe/transfer'
import { backupSource, garmentRows } from './use-backup'

const item = (o: Partial<Item>): Item => ({
  id: 'i1',
  name: 'Tee',
  categoryId: 'c1',
  subcategoryId: 's1',
  size: 'M',
  brand: null,
  locationId: 'l1',
  seasons: ['summer'],
  notes: null,
  favorite: false,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  revision: 1,
  thumbKey: 't',
  mainKey: 'k1',
  tagIds: ['t1'],
  colorIds: ['k1'],
  palette: ['white'],
  ...o,
})
const data = (): WardrobeData => ({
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
  taxonomy: [
    {
      id: 'c1',
      seedKey: 'tops',
      label: null,
      rank: 0,
      itemCount: 2,
      children: [{ id: 's1', parentId: 'c1', seedKey: 'shirts', label: null, rank: 0, itemCount: 1 }],
    },
  ],
  tags: [{ id: 't1', label: 'office', hex: null }],
  locations: [{ id: 'l1', label: 'Home', hex: null }],
  colors: [{ id: 'k1', label: 'Teal', hex: '#008080' }],
  items: [
    item({}),
    item({ id: 'i2', name: 'Old', archivedAt: '2026-02-01T00:00:00Z', mainKey: 'k2' }),
    item({ id: 'i3', name: 'No picture', mainKey: null }),
  ],
  assets: new Map([
    ['k1', { id: 'a1', mainKey: 'k1', width: 10, height: 10, bytes: 5, hasAlpha: true }],
    ['k2', { id: 'a2', mainKey: 'k2', width: 10, height: 10, bytes: 5, hasAlpha: false }],
  ]),
  outfits: [],
})

describe('garmentRows', () => {
  it('lists active garments with canonical names and labels, skips archived and pictureless ones', () => {
    const r = garmentRows(data())
    expect(r.keys).toEqual(['k1'])
    expect(r.skipped).toBe(1)
    expect(r.rows[0]).toMatchObject({
      name: 'Tee',
      category: 'Tops',
      subcategory: 'Shirts',
      tags: ['office'],
      location: 'Home',
      colors: ['white', 'Teal'],
      size: 'M',
    })
  })
})

describe('backupSource', () => {
  it('maps the wardrobe into a source that builds a valid backup with archived garments and shared assets', () => {
    const src = backupSource(data(), new Date('2026-12-27T10:00:00Z'))
    src.assets = src.assets.map((a) => ({ ...a, sha256: 'c'.repeat(64) }))
    const b = buildBackup(src)
    expect(b.garments.map((g) => [g.name, g.archived, g.assetId])).toEqual([
      ['Tee', false, 'a1'],
      ['Old', true, 'a2'],
      ['No picture', false, null],
    ])
    expect(b.exportedAt).toBe('2026-12-27T10:00:00.000Z')
    expect(b.subcategories[0]).toMatchObject({ categoryId: b.categories[0]!.id, seedKey: 'shirts' })
  })
})
