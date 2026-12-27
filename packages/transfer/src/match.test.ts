import { describe, expect, it } from 'vitest'
import { type Catalog, needKey, normLabel, resolveRow } from './match'
import type { ManifestRow } from './manifest'

const row = (o: Partial<ManifestRow> = {}): ManifestRow => ({
  row: 2,
  image: 'a.png',
  name: '',
  category: 'Tops',
  subcategory: '',
  seasons: [],
  tags: [],
  size: '',
  location: '',
  brand: '',
  colors: [],
  notes: '',
  favorite: false,
  ...o,
})
const catalog: Catalog = {
  categories: [
    { id: 'c-tops', names: ['Tops', 'Верхній одяг'], children: [{ id: 's-shirts', names: ['Shirts'] }] },
    { id: 'c-shoes', names: ['Footwear', 'Shoes'], children: [] },
    { id: 'c-dup1', names: ['Twin'], children: [] },
    { id: 'c-dup2', names: ['twin'], children: [] },
  ],
  tags: [{ id: 't1', label: 'Office' }],
  locations: [{ id: 'l1', label: 'Home' }],
  colors: [{ id: 'k1', label: 'Teal' }],
  palette: ['white', 'black'],
}

describe('resolveRow', () => {
  it('matches trimmed, case-insensitive owner labels and canonical names', () => {
    expect(resolveRow(row({ category: '  tOPS ' }), catalog).categoryId).toBe('c-tops')
    expect(resolveRow(row({ category: 'верхній   одяг' }), catalog).categoryId).toBe('c-tops')
    expect(resolveRow(row({ category: 'Shoes' }), catalog).categoryId).toBe('c-shoes')
  })
  it('matches a child only under its own parent', () => {
    const r = resolveRow(row({ subcategory: 'shirts' }), catalog)
    expect([r.categoryId, r.subcategoryId, r.needs]).toEqual(['c-tops', 's-shirts', []])
    const wrong = resolveRow(row({ category: 'Shoes', subcategory: 'Shirts' }), catalog)
    expect(wrong.subcategoryId).toBeNull()
    expect(wrong.needs).toEqual([{ kind: 'subcategory', label: 'Shirts', parent: 'Shoes' }])
  })
  it('proposes new labels instead of guessing, and a child of a new parent is also new', () => {
    const r = resolveRow(row({ category: 'Hats', subcategory: 'Berets' }), catalog)
    expect(r.categoryId).toBeNull()
    expect(r.needs).toEqual([
      { kind: 'category', label: 'Hats' },
      { kind: 'subcategory', label: 'Berets', parent: 'Hats' },
    ])
  })
  it('refuses ambiguous matches', () => {
    expect(resolveRow(row({ category: 'twin' }), catalog).errors).toEqual([
      { field: 'category', code: 'ambiguous_label' },
    ])
    const dupSub: Catalog = {
      ...catalog,
      categories: [
        {
          id: 'c',
          names: ['Tops'],
          children: [
            { id: 'a', names: ['X'] },
            { id: 'b', names: ['x'] },
          ],
        },
      ],
      tags: [
        { id: '1', label: 'a' },
        { id: '2', label: 'A' },
      ],
      locations: [
        { id: '1', label: 'a' },
        { id: '2', label: 'A' },
      ],
      colors: [
        { id: '1', label: 'a' },
        { id: '2', label: 'A' },
      ],
    }
    const r = resolveRow(row({ subcategory: 'x', tags: ['a'], location: 'a', colors: ['a'] }), dupSub)
    expect(r.errors.map((e) => e.field)).toEqual(['subcategory', 'tags', 'location', 'colors'])
  })
  it('resolves tags, location and colors, using the palette before custom colors', () => {
    const r = resolveRow(
      row({ tags: ['office', 'Party'], location: 'HOME', colors: ['White', 'white', 'teal', 'Mauve'] }),
      catalog,
    )
    expect([r.tagIds, r.locationId, r.palette, r.colorIds]).toEqual([['t1'], 'l1', ['white'], ['k1']])
    expect(r.needs).toEqual([
      { kind: 'tag', label: 'Party' },
      { kind: 'color', label: 'Mauve' },
    ])
    expect(resolveRow(row({ location: 'Cabin' }), catalog).needs).toEqual([
      { kind: 'location', label: 'Cabin' },
    ])
  })
})

describe('keys', () => {
  it('merges spellings of the same new label', () => {
    expect(needKey({ kind: 'tag', label: ' Party ' })).toBe(needKey({ kind: 'tag', label: 'party' }))
    expect(needKey({ kind: 'subcategory', label: 'x', parent: 'A' })).not.toBe(
      needKey({ kind: 'subcategory', label: 'x', parent: 'B' }),
    )
    expect(normLabel('  A   b ')).toBe('a b')
  })
})
