import type { AppClient } from './client'
import { listDictionary, type DictionaryEntry } from './dictionaries'
import { DataError } from './errors'
import { EMPTY_FILTERS, listItems, type Item } from './items'
import { getOutfit, listOutfits, type OutfitRecord } from './outfits'
import { listTaxonomy, type Category } from './taxonomy'

export interface AssetInfo {
  id: string
  mainKey: string
  width: number
  height: number
  bytes: number
  hasAlpha: boolean
}
export interface SettingsData {
  locale: string
  theme: string
  borders: boolean
  cardMode: string
  columnsPhone: number
  columnsTablet: number
  columnsDesktop: number
  batchSize: number
}
/** Everything an export needs, read through the member's own scoped reads. No identity, roles, links or quotas. */
export interface WardrobeData {
  settings: SettingsData
  taxonomy: Category[]
  tags: DictionaryEntry[]
  locations: DictionaryEntry[]
  colors: DictionaryEntry[]
  /** Active and archived garments. */
  items: Item[]
  /** Optimized main images by object key. */
  assets: Map<string, AssetInfo>
  outfits: OutfitRecord[]
}

const PAGE = 100

async function allItems(c: AppClient, archived: boolean): Promise<Item[]> {
  const out: Item[] = []
  let cursor = null as Awaited<ReturnType<typeof listItems>>['next']
  do {
    const p = await listItems(c, { ...EMPTY_FILTERS, archived }, 'created_desc', cursor, PAGE)
    out.push(...p.items)
    cursor = p.next
  } while (cursor)
  return out
}

async function outfitIds(c: AppClient): Promise<string[]> {
  const ids = new Set<string>()
  for (const view of ['published', 'drafts'] as const) {
    let cursor = null as Awaited<ReturnType<typeof listOutfits>>['next']
    do {
      const p = await listOutfits(c, view, null, cursor, PAGE)
      for (const o of p.items) ids.add(o.id)
      cursor = p.next
    } while (cursor)
  }
  return [...ids]
}

/** Runs `work` over `items` at most `limit` at a time, keeping the order of results. */
async function mapLimit<T, R>(items: readonly T[], limit: number, work: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const lane = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await work(items[i] as T)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane))
  return out
}

export async function readWardrobe(c: AppClient): Promise<WardrobeData> {
  const [s, taxonomy, tags, locations, colors, active, archived, ids] = await Promise.all([
    c.from('user_settings').select('*').maybeSingle(),
    listTaxonomy(c),
    listDictionary(c, 'tags'),
    listDictionary(c, 'locations'),
    listDictionary(c, 'colors'),
    allItems(c, false),
    allItems(c, true),
    outfitIds(c),
  ])
  if (s.error || !s.data) throw new DataError('request_failed')
  const items = [...active, ...archived]
  const keys = [...new Set(items.flatMap((i) => (i.mainKey ? [i.mainKey] : [])))]
  const assets = new Map<string, AssetInfo>()
  for (let i = 0; i < keys.length; i += PAGE) {
    const { data, error } = await c
      .from('image_assets')
      .select('id, main_key, width, height, main_bytes, has_alpha')
      .in('main_key', keys.slice(i, i + PAGE))
    if (error) throw new DataError('request_failed')
    for (const a of data)
      assets.set(a.main_key, {
        id: a.id,
        mainKey: a.main_key,
        width: a.width,
        height: a.height,
        bytes: Number(a.main_bytes),
        hasAlpha: a.has_alpha,
      })
  }
  const outfits = (await mapLimit(ids, 3, (id) => getOutfit(c, id))).filter(
    (o): o is OutfitRecord => o !== null,
  )
  return {
    settings: {
      locale: s.data.locale,
      theme: s.data.theme,
      borders: s.data.borders,
      cardMode: s.data.card_mode,
      columnsPhone: s.data.columns_phone,
      columnsTablet: s.data.columns_tablet,
      columnsDesktop: s.data.columns_desktop,
      batchSize: s.data.batch_size,
    },
    taxonomy,
    tags,
    locations,
    colors,
    items,
    assets,
    outfits,
  }
}
