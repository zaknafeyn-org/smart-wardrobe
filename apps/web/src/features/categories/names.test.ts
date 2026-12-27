import { describe, expect, it } from 'vitest'
import { displayName, errorKey, isNameTaken, moveId, normalizeName } from './names'

describe('names', () => {
  it('normalizes case and whitespace', () =>
    expect(normalizeName('  Hats   AND  Caps ')).toBe('hats and caps'))
  it('uses the stored label, else the translated default', () => {
    const t = (k: string) => `T(${k})`
    expect(displayName(t, { seedKey: 'tops', label: null })).toBe('T(taxonomy.tops)')
    expect(displayName(t, { seedKey: 'tops', label: 'Mine' })).toBe('Mine')
  })
  it('detects clashes including with translated defaults, but not with itself', () => {
    const names = ['Tops', 'Capes']
    expect(isNameTaken(names, ' tops ')).toBe(true)
    expect(isNameTaken(names, 'Hats')).toBe(false)
    expect(isNameTaken(names, 'capes', 'Capes')).toBe(false) // renaming to a different case of itself
    expect(isNameTaken(names, 'Tops', 'Capes')).toBe(true)
  })
  it('moves within bounds and refuses at the edges', () => {
    expect(moveId(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveId(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b'])
    expect(moveId(['a', 'b', 'c'], 0, -1)).toBeNull()
    expect(moveId(['a', 'b', 'c'], 2, 1)).toBeNull()
    expect(moveId(['a'], 5, 1)).toBeNull()
  })
  it('maps error codes to translation keys per namespace', () => {
    expect(errorKey('manage', { code: 'duplicate_name' })).toBe('manage.errDuplicate')
    expect(errorKey('manage', { code: 'stale_order' })).toBe('manage.errStale')
    expect(errorKey('manage', { code: 'destination_required' })).toBe('manage.errDestination')
    expect(errorKey('manage', new Error('x'))).toBe('manage.errGeneric')
    expect(errorKey('dict', { code: 'invalid_name' })).toBe('dict.errInvalid')
    expect(errorKey('dict', { code: 'stale_order' })).toBe('dict.errGeneric')
    expect(errorKey('dict', null)).toBe('dict.errGeneric')
  })
})
