import { EMPTY_FILTERS } from '@smart-wardrobe/database'
import { describe, expect, it } from 'vitest'
import { activeFilterCount, hasAnyFilter, resetFilters, toggleIn } from './filters'

describe('filters', () => {
  it('counts groups, not values, and ignores search and view', () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0)
    expect(activeFilterCount({ ...EMPTY_FILTERS, search: 'x', archived: true })).toBe(0)
    const f = {
      ...EMPTY_FILTERS,
      seasons: ['spring', 'summer'] as const,
      palette: ['blue'] as const,
      colorIds: ['c'],
      size: ' M ',
      favorite: true,
      categoryId: 'k',
      tagIds: ['t'],
      locationIds: ['l'],
    }
    expect(activeFilterCount({ ...f, seasons: [...f.seasons], palette: [...f.palette] })).toBe(7)
  })
  it('reports whether anything narrows the list', () => {
    expect(hasAnyFilter(EMPTY_FILTERS)).toBe(false)
    expect(hasAnyFilter({ ...EMPTY_FILTERS, search: ' a ' })).toBe(true)
    expect(hasAnyFilter({ ...EMPTY_FILTERS, search: '  ' })).toBe(false)
  })
  it('toggles values immutably', () => {
    const a = ['x']
    expect(toggleIn(a, 'y')).toEqual(['x', 'y'])
    expect(toggleIn(a, 'x')).toEqual([])
    expect(a).toEqual(['x'])
  })
  it('reset keeps the archive view', () => {
    expect(resetFilters({ ...EMPTY_FILTERS, archived: true, search: 'a', favorite: true })).toEqual({
      ...EMPTY_FILTERS,
      archived: true,
    })
  })
})
