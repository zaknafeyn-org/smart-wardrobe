export type ThemePreference = 'system' | 'light' | 'dark'

export function resolveTheme(pref: ThemePreference, systemDark: boolean): 'light' | 'dark' {
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref
}

/** Applies the resolved theme to <html>. Safe to call before React mounts. */
export function applyTheme(
  pref: ThemePreference,
  root: HTMLElement = document.documentElement,
): 'light' | 'dark' {
  const systemDark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
  const resolved = resolveTheme(pref, systemDark)
  root.classList.toggle('dark', resolved === 'dark')
  return resolved
}
