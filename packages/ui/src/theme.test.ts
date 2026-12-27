import { describe, expect, it, vi } from 'vitest'
import { applyTheme, resolveTheme } from './theme'

describe('theme', () => {
  it('resolves system by the OS preference and passes explicit choices through', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
  it('toggles the dark class on the root element', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const root = document.createElement('html')
    expect(applyTheme('dark', root)).toBe('dark')
    expect(root.classList.contains('dark')).toBe(true)
    expect(applyTheme('light', root)).toBe('light')
    expect(root.classList.contains('dark')).toBe(false)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    expect(applyTheme('system', root)).toBe('dark')
    vi.unstubAllGlobals()
  })
})
