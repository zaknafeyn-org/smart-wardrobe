import { EMPTY_FILTERS } from '@smart-wardrobe/database'
import { describe, expect, it, vi } from 'vitest'
import { resetSession } from '../../shared/session'
import { toggle } from './selection'
import { createSessionStore, wardrobeSession } from './session-store'

describe('wardrobe session store', () => {
  it('clears selection and scroll when the list changes', () => {
    const s = createSessionStore()
    s.setSelecting(true)
    s.setSelection(toggle(s.get().selection, 'a'))
    s.rememberScroll(400)
    s.setFilters({ ...EMPTY_FILTERS, favorite: true })
    expect(s.get()).toMatchObject({ selecting: false, scrollY: 0 })
    expect(s.get().selection.size).toBe(0)
    s.setSelecting(true)
    s.setSelection(toggle(s.get().selection, 'a'))
    s.setSort('name_asc')
    expect(s.get().selection.size).toBe(0)
    expect(s.get().sort).toBe('name_asc')
  })
  it('leaving select mode drops the selection; scroll is remembered silently', () => {
    const s = createSessionStore()
    const seen = vi.fn()
    s.subscribe(seen)
    s.setSelecting(true)
    s.setSelection(toggle(s.get().selection, 'a'))
    s.setSelecting(false)
    expect(s.get().selection.size).toBe(0)
    const calls = seen.mock.calls.length
    s.rememberScroll(10)
    expect(seen.mock.calls.length).toBe(calls)
    expect(s.get().scrollY).toBe(10)
  })
  it('unsubscribes', () => {
    const s = createSessionStore()
    const f = vi.fn()
    s.subscribe(f)()
    s.reset()
    expect(f).not.toHaveBeenCalled()
  })
  it('is wiped by the session reset that sign-out triggers', () => {
    wardrobeSession.setFilters({ ...EMPTY_FILTERS, search: 'secret' })
    wardrobeSession.rememberScroll(99)
    resetSession()
    expect(wardrobeSession.get().filters).toEqual(EMPTY_FILTERS)
    expect(wardrobeSession.get().scrollY).toBe(0)
  })
})
