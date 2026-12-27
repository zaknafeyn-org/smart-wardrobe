import { describe, expect, it } from 'vitest'
import en from '../locales/en.json'
import fr from '../locales/fr.json'
import uk from '../locales/uk.json'
import { detectLocale } from './locale'

describe('detectLocale', () => {
  it('prefers a stored override', () => expect(detectLocale('fr', ['uk'])).toBe('fr'))
  it('ignores an invalid stored value', () => expect(detectLocale('de', ['uk-UA'])).toBe('uk'))
  it('matches the primary subtag, case-insensitively, in order of preference', () => {
    expect(detectLocale(null, ['de-DE', 'FR-ca', 'uk'])).toBe('fr')
  })
  it('falls back to English', () => {
    expect(detectLocale(null, ['de', 'ja'])).toBe('en')
    expect(detectLocale(null, [])).toBe('en')
  })
})

const PLURAL = /_(zero|one|two|few|many|other)$/
const flatten = (o: unknown, prefix = ''): Record<string, string> =>
  Object.entries(o as Record<string, unknown>).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k
    return typeof v === 'string' ? { ...acc, [key]: v } : { ...acc, ...flatten(v, key) }
  }, {})
const base = (k: string) => k.replace(PLURAL, '')
const placeholders = (s: string) => [...s.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort()

describe('translation resources', () => {
  const locales = { en: flatten(en), uk: flatten(uk), fr: flatten(fr) }
  const keysOf = (l: Record<string, string>) => [...new Set(Object.keys(l).map(base))].sort()
  for (const name of ['uk', 'fr'] as const) {
    it(`${name} has exactly the English key set (ignoring plural suffixes)`, () => {
      expect(keysOf(locales[name])).toEqual(keysOf(locales.en))
    })
    it(`${name} has no empty values and the same placeholders`, () => {
      for (const [k, v] of Object.entries(locales[name])) {
        expect(v.trim(), k).not.toBe('')
        const enKey = Object.keys(locales.en).find((e) => base(e) === base(k))!
        expect(placeholders(v), k).toEqual(placeholders(locales.en[enKey]!))
      }
    })
  }
  it('Ukrainian defines all four plural categories for counts', () => {
    for (const c of ['one', 'few', 'many', 'other']) expect(locales.uk[`clothes.count_${c}`]).toBeTruthy()
  })
})
