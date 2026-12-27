import { describe, expect, it } from 'vitest'
import { columnsFor } from './use-grid-columns'

const p = { columns_phone: 2, columns_tablet: 5, columns_desktop: 6 }
describe('columnsFor', () => {
  it('uses design-system breakpoints', () => {
    expect(columnsFor(320, p)).toBe(2)
    expect(columnsFor(767, p)).toBe(2)
    expect(columnsFor(768, p)).toBe(5)
    expect(columnsFor(1023, p)).toBe(5)
    expect(columnsFor(1024, p)).toBe(6)
  })
})
