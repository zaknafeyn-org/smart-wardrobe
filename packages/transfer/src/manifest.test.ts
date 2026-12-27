import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { MAX_ROWS, parseManifest, parseSeasons } from './manifest'

const rows = (n: number) =>
  'image,category\n' + Array.from({ length: n }, (_, i) => `i${i}.png,Tops`).join('\n')

describe('the included example manifest', () => {
  it('parses all three rows with every column', () => {
    const m = parseManifest(readFileSync(new URL('../../../examples/manifest.csv', import.meta.url), 'utf8'))
    expect(m.issues).toEqual([])
    expect(m.unknownHeaders).toEqual([])
    expect(m.rows).toHaveLength(3)
    expect(m.rows[0]).toEqual({
      row: 2,
      image: 'images/white-shirt.png',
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
    })
    expect(m.rows[1]!.seasons).toEqual(['spring', 'summer', 'autumn', 'winter'])
    expect(m.rows[1]!.size).toBe('32')
    expect(m.rows[1]!.favorite).toBe(false)
    expect(m.rows[2]!.colors).toEqual(['white', 'black'])
  })
})

describe('parseManifest', () => {
  it('is order independent, case-insensitive in headers and ignores unknown ones with a note', () => {
    const m = parseManifest('Category,IMAGE,Mystery\nTops,a.png,x\n')
    expect(m.rows).toHaveLength(1)
    expect(m.unknownHeaders).toEqual(['mystery'])
  })
  it('refuses repeated headers and missing required columns', () => {
    expect(() => parseManifest('image,image,category\na,b,c')).toThrowError('duplicate_header')
    expect(() => parseManifest('image,name\na,b')).toThrowError('missing_column')
    expect(() => parseManifest('category,name\na,b')).toThrowError('missing_column')
  })
  it('refuses an empty manifest', () => {
    expect(() => parseManifest('')).toThrowError('manifest_empty')
    expect(() => parseManifest('image,category\n')).toThrowError('manifest_empty')
  })
  it('never truncates: 100 rows pass, 101 are refused whole', () => {
    expect(parseManifest(rows(MAX_ROWS)).rows).toHaveLength(100)
    expect(() => parseManifest(rows(MAX_ROWS + 1))).toThrowError('too_many_rows')
  })
  it('collects every problem of a row and still reads the good rows', () => {
    const m = parseManifest(
      'image,category,seasons,favorite\n,,monsoon,maybe\na.png,Tops,all,\nb.png,Tops,summer|winter,TRUE\n',
    )
    expect(m.issues.map((i) => `${i.row}:${i.field}:${i.code}`)).toEqual([
      '2:image:required',
      '2:category:required',
      '2:seasons:invalid_season',
      '2:favorite:invalid_favorite',
    ])
    expect(m.rows.map((r) => [r.row, r.favorite, r.seasons.length])).toEqual([
      [3, false, 4],
      [4, true, 2],
    ])
  })
  it('keeps size as text and decodes the formula guard', () => {
    const m = parseManifest("image,category,size,name\na.png,Tops,007,'=SUM(A1)\n")
    expect(m.rows[0]!.size).toBe('007')
    expect(m.rows[0]!.name).toBe('=SUM(A1)')
  })
  it('splits tags with escaped pipes', () => {
    expect(parseManifest('image,category,tags\na.png,Tops,a%7Cb|c\n').rows[0]!.tags).toEqual(['a|b', 'c'])
  })
})

describe('parseSeasons', () => {
  it('accepts names, repeats and all alone', () => {
    expect(parseSeasons('')).toEqual([])
    expect(parseSeasons('winter|winter|spring')).toEqual(['winter', 'spring'])
    expect(parseSeasons('ALL')).toEqual(['spring', 'summer', 'autumn', 'winter'])
  })
  it('refuses all mixed with others and unknown names', () => {
    expect(parseSeasons('all|summer')).toBeNull()
    expect(parseSeasons('fall')).toBeNull()
  })
})
