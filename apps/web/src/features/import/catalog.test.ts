import { describe, expect, it } from 'vitest'
import { buildCatalog } from './catalog'

const t = (k: string) => (k === 'taxonomy.tops' ? 'Верх' : k)
describe('buildCatalog', () => {
  it('answers to the translated default and the English seed name, or to a custom label', () => {
    const c = buildCatalog(
      [
        { id: 'a', seedKey: 'tops', label: null, children: [{ id: 'a1', seedKey: 'shirts', label: null }] },
        { id: 'b', seedKey: 'tops', label: 'My tops', children: [] },
        { id: 'c', seedKey: null, label: 'Mine', children: [] },
        { id: 'd', seedKey: 'no_such_key', label: null, children: [] },
      ],
      [{ id: 't', label: 'x' }],
      [],
      [],
      ['white'],
      t,
    )
    expect(c.categories.map((x) => x.names)).toEqual([
      ['Верх', 'Tops'],
      ['My tops', 'Tops'],
      ['Mine'],
      ['taxonomy.no_such_key'],
    ])
    expect(c.categories[0]!.children[0]!.names).toEqual(['taxonomy.shirts', 'Shirts'])
    expect(c.tags).toEqual([{ id: 't', label: 'x' }])
    expect(c.palette).toEqual(['white'])
  })
})
