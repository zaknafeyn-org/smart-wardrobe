import type { Catalog } from '@smart-wardrobe/transfer'
import en from '../../locales/en.json'

interface Taxonomy {
  id: string
  seedKey: string | null
  label: string | null
  children: { id: string; seedKey: string | null; label: string | null }[]
}
type Entry = { id: string; label: string }

const canonical = (seedKey: string | null): string[] => {
  const name = seedKey ? (en.taxonomy as Record<string, string>)[seedKey] : undefined
  return name ? [name] : []
}
/** Every spelling a seeded or custom row answers to: its own label or translated default, and the English seed name. */
const names = (r: { seedKey: string | null; label: string | null }, t: (k: string) => string): string[] => [
  ...(r.label ? [r.label] : r.seedKey ? [t(`taxonomy.${r.seedKey}`)] : []),
  ...canonical(r.seedKey),
]

export function buildCatalog(
  taxonomy: readonly Taxonomy[],
  tags: readonly Entry[],
  locations: readonly Entry[],
  colors: readonly Entry[],
  palette: readonly string[],
  t: (k: string) => string,
): Catalog {
  return {
    categories: taxonomy.map((c) => ({
      id: c.id,
      names: names(c, t),
      children: c.children.map((s) => ({ id: s.id, names: names(s, t) })),
    })),
    tags: [...tags],
    locations: [...locations],
    colors: [...colors],
    palette,
  }
}
