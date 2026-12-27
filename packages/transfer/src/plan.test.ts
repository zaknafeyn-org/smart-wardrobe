import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { png, zip, JPEG } from './fixtures'
import type { Catalog } from './match'
import { errorsCsv, extractImage, messageFor, planImport, sha256Hex } from './plan'
import { parseCsv } from './csv'
import { DEFAULT_LIMITS } from './zip'

const catalog: Catalog = {
  categories: [
    { id: 'c-tops', names: ['Tops'], children: [{ id: 's-shirts', names: ['Shirts'] }] },
    { id: 'c-bottoms', names: ['Bottoms'], children: [{ id: 's-jeans', names: ['Jeans'] }] },
    { id: 'c-shoes', names: ['Shoes'], children: [{ id: 's-sneakers', names: ['Sneakers'] }] },
  ],
  tags: [{ id: 't-casual', label: 'casual' }],
  locations: [{ id: 'l-home', label: 'Home' }],
  colors: [],
  palette: ['white', 'black', 'blue'],
}
const example = readFileSync(new URL('../../../examples/manifest.csv', import.meta.url), 'utf8')
const three = () =>
  zip({
    'manifest.csv': example,
    'images/white-shirt.png': png(1),
    'images/blue-jeans.png': png(2),
    'images/sneakers.png': png(3),
  })
const err = async (z: Uint8Array) => {
  try {
    await planImport(z, catalog)
  } catch (e) {
    return (e as { code: string }).code
  }
  return 'no error'
}

describe('planImport with the included example', () => {
  it('plans all three rows, finds the new labels it needs and hashes every image', async () => {
    const { plan } = await planImport(three(), catalog)
    expect(plan.invalid).toEqual([])
    expect(plan.rows.map((r) => r.issues)).toEqual([[], [], []])
    expect(plan.rows.map((r) => r.format)).toEqual(['png', 'png', 'png'])
    expect(plan.rows[0]!.sourceHash).toBe(await sha256Hex(png(1)))
    expect(plan.rows.map((r) => r.duplicate)).toEqual([null, null, null])
    expect(plan.warnings).toEqual([])
    expect(plan.needs.map((n) => [n.kind, n.label, n.rows])).toEqual([
      ['tag', 'office', [2]],
      ['tag', 'sport', [4]],
    ])
    expect(plan.rows[1]!.resolved).toMatchObject({
      categoryId: 'c-bottoms',
      subcategoryId: 's-jeans',
      palette: ['blue'],
    })
  })
  it('extracts the bytes of a planned image under the same limits', async () => {
    const z = three()
    const { entries } = await planImport(z, catalog)
    expect(extractImage(z, entries, 'images/sneakers.png')).toEqual(png(3))
    expect(() => extractImage(z, entries, 'images/none.png')).toThrowError('image_missing')
  })
})

describe('planImport row outcomes', () => {
  const m = (...lines: string[]) => 'image,category,subcategory\n' + lines.join('\n') + '\n'
  it('marks missing, unsafe and unsupported images per row (matching file names case-insensitively) and warns about unreferenced files', async () => {
    const z = zip({
      'manifest.csv': m(
        'images/gone.png,Tops,',
        '../x.png,Tops,',
        'images/text.png,Tops,',
        'images/OK.png,Tops,',
      ),
      'images/text.png': new TextEncoder().encode('just words'),
      'images/ok.png': JPEG,
      'images/spare.png': png(9),
    })
    const { plan } = await planImport(z, catalog)
    expect(plan.rows.map((r) => r.issues.map((i) => i.code))).toEqual([
      ['image_missing'],
      ['unsafe_image_path'],
      ['unsupported_image'],
      [],
    ])
    expect(plan.warnings).toEqual([{ code: 'unreferenced_image', detail: 'images/spare.png' }])
    expect(plan.rows[3]!.format).toBe('jpeg')
  })
  it('lists a repeated file and identical bytes under another name as duplicates, not as errors', async () => {
    const z = zip({
      'manifest.csv': m('a.png,Tops,', 'a.png,Tops,', 'b.png,Tops,', 'c.png,Tops,'),
      'a.png': png(1),
      'b.png': png(1),
      'c.png': png(2),
    })
    const { plan } = await planImport(z, catalog)
    expect(plan.rows.map((r) => r.duplicate)).toEqual([null, 'repeated_file', 'same_in_batch', null])
    expect(plan.rows.every((r) => r.issues.length === 0)).toBe(true)
  })
  it('keeps invalid manifest rows apart and reports unknown headers', async () => {
    const z = zip({ 'manifest.csv': 'image,category,colour\n,Tops,x\na.png,Tops,y\n', 'a.png': png(1) })
    const { plan } = await planImport(z, catalog)
    expect(plan.invalid).toEqual([{ row: 2, image: '', field: 'image', code: 'required' }])
    expect(plan.rows).toHaveLength(1)
    expect(plan.warnings).toEqual([{ code: 'unknown_header', detail: 'colour' }])
  })
  it('does not ask for approval for rows that cannot be imported anyway', async () => {
    const z = zip({ 'manifest.csv': m('gone.png,Hats,', 'a.png,Scarves,'), 'a.png': png(1) })
    const { plan } = await planImport(z, catalog)
    expect(plan.needs.map((n) => n.label)).toEqual(['Scarves'])
  })
  it('merges the same new label across rows', async () => {
    const z = zip({
      'manifest.csv': m('a.png,Hats,Caps', 'b.png, hats ,caps'),
      'a.png': png(1),
      'b.png': png(2),
    })
    const { plan } = await planImport(z, catalog)
    expect(plan.needs.map((n) => [n.kind, n.label, n.rows])).toEqual([
      ['category', 'Hats', [2, 3]],
      ['subcategory', 'Caps', [2, 3]],
    ])
  })
  it('flags an ambiguous label as a row error', async () => {
    const dup: Catalog = {
      ...catalog,
      categories: [...catalog.categories, { id: 'x', names: ['tops'], children: [] }],
    }
    const z = zip({ 'manifest.csv': m('a.png,Tops,'), 'a.png': png(1) })
    const { plan } = await planImport(z, dup)
    expect(plan.rows[0]!.issues).toEqual([{ field: 'category', code: 'ambiguous_label' }])
  })
})

describe('planImport refuses the whole archive', () => {
  it('without a manifest', async () => expect(await err(zip({ 'a.png': png(1) }))).toBe('manifest_missing'))
  it('with a nested archive or an executable posing as a picture', async () => {
    const man = 'image,category\na.png,Tops\n'
    expect(await err(zip({ 'manifest.csv': man, 'a.png': new Uint8Array([0x50, 0x4b, 3, 4, 0]) }))).toBe(
      'nested_archive',
    )
    expect(await err(zip({ 'manifest.csv': man, 'a.png': new Uint8Array([0x4d, 0x5a, 0x90, 0]) }))).toBe(
      'unexpected_format',
    )
  })
  it('when the images together exceed the inflated budget', async () => {
    const man = 'image,category\na.png,Tops\nb.png,Tops\n'
    const big = new Uint8Array([...png(1), ...new Uint8Array(1000)])
    const z = zip({
      'manifest.csv': man,
      'a.png': big,
      'b.png': new Uint8Array([...png(2), ...new Uint8Array(1000)]),
    })
    expect(await err(z)).toBe('no error')
    await expect(planImport(z, catalog, { ...DEFAULT_LIMITS, totalBytes: 1500 })).rejects.toMatchObject({
      code: 'archive_too_large',
    })
  })
  it('for a manifest over the row cap', async () => {
    const man = 'image,category\n' + Array.from({ length: 101 }, () => 'a.png,Tops').join('\n')
    expect(await err(zip({ 'manifest.csv': man, 'a.png': png(1) }))).toBe('too_many_rows')
  })
})

describe('errors.csv', () => {
  it('has the documented header, fixed messages and guarded cells', () => {
    const csv = errorsCsv([
      { row: 3, image: '=evil.png', field: 'image', code: 'image_missing' },
      { row: 4, image: 'a,b.png', field: '', code: 'something_new' },
    ])
    const t = parseCsv(csv)
    expect(t[0]).toEqual(['row', 'image', 'field', 'code', 'message'])
    expect(t[1]).toEqual(['3', "'=evil.png", 'image', 'image_missing', messageFor('image_missing')])
    expect(t[2]![1]).toBe('a,b.png')
    expect(t[2]![4]).toBe('The row could not be imported.')
    expect(csv).not.toMatch(/token|secret|key/i)
  })
})
