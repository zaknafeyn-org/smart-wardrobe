import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from '../locales/en.json'
import fr from '../locales/fr.json'
import uk from '../locales/uk.json'
import { detectLocale, STORAGE_KEY, type Locale } from './locale'

export const resources = {
  en: { translation: en },
  uk: { translation: uk },
  fr: { translation: fr },
} as const

export function initialLocale(): Locale {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(STORAGE_KEY)
  } catch {
    /* storage unavailable (private mode): fall through to browser detection */
  }
  return detectLocale(stored, navigator.languages?.length ? navigator.languages : [navigator.language])
}

void i18next.use(initReactI18next).init({
  resources,
  lng: initialLocale(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

/** Changes language and mirrors the choice locally so it survives reloads and applies before sign-in. */
export async function setLocale(locale: Locale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    /* ignore */
  }
  document.documentElement.lang = locale
  await i18next.changeLanguage(locale)
}
export { i18next }
