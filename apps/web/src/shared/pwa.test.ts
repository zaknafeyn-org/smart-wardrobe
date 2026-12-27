import { beforeEach, describe, expect, it, vi } from 'vitest'
import { guardRestoredPages } from './pwa'

const show = (persisted: boolean) => {
  const e = new Event('pageshow') as Event & { persisted: boolean }
  Object.defineProperty(e, 'persisted', { value: persisted })
  window.dispatchEvent(e)
}
describe('a page restored from history', () => {
  const reload = vi.fn()
  guardRestoredPages(reload)
  beforeEach(() => {
    reload.mockClear()
    localStorage.clear()
  })
  it('reloads to the sign-in gate when nobody is signed in', () => {
    show(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })
  it('is left alone when it is a normal load or a session exists', () => {
    show(false)
    localStorage.setItem('sb-abc-auth-token', '{}')
    show(true)
    expect(reload).not.toHaveBeenCalled()
  })
})
