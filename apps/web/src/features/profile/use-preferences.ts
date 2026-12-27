import { updateNames, updateSettings, type Account, type SettingsPatch } from '@smart-wardrobe/database'
import { applyTheme, type ThemePreference } from '@smart-wardrobe/ui'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { setLocale } from '../../shared/i18n'
import type { Locale } from '../../shared/locale'
import { getClient } from '../../shared/supabase'

const THEME_KEY = 'sw.theme'

/** Applies server-held display preferences to the document and mirrors device-level ones locally. */
export function useApplyPreferences(account: Account | null) {
  const s = account?.settings
  useEffect(() => {
    if (!s) return
    void setLocale(s.locale as Locale)
    applyTheme(s.theme as ThemePreference)
    try {
      localStorage.setItem(THEME_KEY, s.theme)
    } catch {
      /* ignore */
    }
  }, [s])
}

export function useSavePreferences(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: SettingsPatch) => updateSettings(getClient(), userId, patch),
    onSuccess: (settings) =>
      qc.setQueryData<Account | 'denied'>(['account', userId], (old) =>
        old && old !== 'denied' ? { ...old, settings } : old,
      ),
  })
}

export function useSaveNames(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (n: { firstName: string; lastName: string }) => updateNames(getClient(), userId, n),
    onSuccess: (_v, n) =>
      qc.setQueryData<Account | 'denied'>(['account', userId], (old) =>
        old && old !== 'denied' && old.profile
          ? {
              ...old,
              profile: {
                ...old.profile,
                firstName: n.firstName.trim() || null,
                lastName: n.lastName.trim() || null,
              },
            }
          : old,
      ),
  })
}

export function readStoredTheme(): 'system' | 'light' | 'dark' {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}
