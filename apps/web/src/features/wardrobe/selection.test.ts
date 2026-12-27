import { describe, expect, it } from 'vitest'
import { EMPTY_SELECTION, keepLoaded, selectAll, toggle } from './selection'

describe('selection', () => {
  it('toggles without mutating the previous value', () => {
    const a = toggle(EMPTY_SELECTION, 'x')
    expect([...a]).toEqual(['x'])
    expect(EMPTY_SELECTION.size).toBe(0)
    expect(toggle(a, 'x').size).toBe(0)
  })
  it('selects all and keeps only loaded ids', () => {
    const all = selectAll(['a', 'b', 'c'])
    expect([...keepLoaded(all, ['a', 'c', 'z'])].sort()).toEqual(['a', 'c'])
    expect(keepLoaded(all, ['a', 'b', 'c'])).toBe(all)
  })
})
