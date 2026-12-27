import type { Item } from '@smart-wardrobe/database'
import { describe, expect, it } from 'vitest'
import { diffPatch, toForm } from './edit-form'

const item: Item = {
  id: 'i',
  name: 'Shirt',
  categoryId: 'c',
  subcategoryId: 's',
  size: 'M',
  brand: null,
  locationId: null,
  seasons: ['spring'],
  notes: null,
  favorite: false,
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
  revision: 3,
  thumbKey: null,
  mainKey: null,
  tagIds: ['t1', 't2'],
  colorIds: [],
  palette: ['blue'],
}
describe('edit form', () => {
  it('round-trips with no changes', () => {
    expect(diffPatch(item, toForm(item))).toEqual({})
  })
  it('sends only changed fields, trims text and turns blanks into null', () => {
    const f = {
      ...toForm(item),
      name: '  ',
      brand: ' Acme ',
      favorite: true,
      seasons: ['spring' as const, 'winter' as const],
    }
    expect(diffPatch(item, f)).toEqual({
      name: null,
      brand: 'Acme',
      favorite: true,
      seasons: ['spring', 'winter'],
    })
  })
  it('treats tag and color order as irrelevant but sends colors as a pair', () => {
    expect(diffPatch(item, { ...toForm(item), tagIds: ['t2', 't1'] })).toEqual({})
    expect(diffPatch(item, { ...toForm(item), palette: ['blue', 'red'] })).toEqual({
      colorIds: [],
      palette: ['blue', 'red'],
    })
    expect(diffPatch(item, { ...toForm(item), tagIds: [] })).toEqual({ tagIds: [] })
  })
  it('a category change always states the child, so it can be cleared', () => {
    expect(diffPatch(item, { ...toForm(item), categoryId: 'c2', subcategoryId: '' })).toEqual({
      categoryId: 'c2',
      subcategoryId: null,
    })
    expect(diffPatch(item, { ...toForm(item), subcategoryId: '' })).toEqual({ subcategoryId: null })
    expect(diffPatch(item, { ...toForm(item), locationId: 'l' })).toEqual({ locationId: 'l' })
  })
})
