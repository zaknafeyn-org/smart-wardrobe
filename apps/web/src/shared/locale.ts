export const LOCALES = ['en', 'uk', 'fr'] as const
export type Locale = (typeof LOCALES)[number]
export const STORAGE_KEY = 'sw.locale'

const isLocale = (v: string | null | undefined): v is Locale =>
  !!v && (LOCALES as readonly string[]).includes(v)

/** Stored override first, then the first supported browser language (primary subtag), else English. */
export function detectLocale(stored: string | null, browserLanguages: readonly string[]): Locale {
  if (isLocale(stored)) return stored
  for (const tag of browserLanguages) {
    const primary = tag.toLowerCase().split('-')[0]
    if (isLocale(primary)) return primary
  }
  return 'en'
}
