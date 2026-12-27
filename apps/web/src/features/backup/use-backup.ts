import { downloadObject, readWardrobe, type Item, type WardrobeData } from '@smart-wardrobe/database'
import {
  buildBackup,
  checksums,
  garmentZips,
  outfitZip,
  sha256Hex,
  zipInWorker,
  type BackupSource,
  type ExportGarment,
  type ExportOutfit,
  type VersionSource,
  type ZipFile,
} from '@smart-wardrobe/transfer'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getClient } from '../../shared/supabase'
import en from '../../locales/en.json'

export type ExportKind = 'garments' | 'outfits' | 'backup'
export interface Download {
  name: string
  url: string
  bytes: number
}
export interface BackupState {
  busy: ExportKind | null
  progress: { done: number; total: number } | null
  error: string | null
  results: Partial<Record<ExportKind, { files: Download[]; skipped: number }>>
}
const INITIAL: BackupState = { busy: null, progress: null, error: null, results: {} }

const seedName = (r: { seedKey: string | null; label: string | null }): string =>
  r.label ?? (r.seedKey ? ((en.taxonomy as Record<string, string>)[r.seedKey] ?? r.seedKey) : '')

/** `limit` at a time, results in order. */
async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  work: (x: T, i: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const lane = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await work(items[i] as T, i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane))
  return out
}
const fetchBytes = async (key: string): Promise<Uint8Array> =>
  new Uint8Array(await (await downloadObject(getClient(), key)).arrayBuffer())

export function garmentRows(w: WardrobeData): {
  rows: Omit<ExportGarment, 'image'>[]
  keys: string[]
  skipped: number
} {
  const cats = new Map(w.taxonomy.map((c) => [c.id, c]))
  const tags = new Map(w.tags.map((t) => [t.id, t.label]))
  const locs = new Map(w.locations.map((l) => [l.id, l.label]))
  const cols = new Map(w.colors.map((c) => [c.id, c.label]))
  const rows: Omit<ExportGarment, 'image'>[] = []
  const keys: string[] = []
  let skipped = 0
  for (const i of w.items.filter((x) => !x.archivedAt)) {
    if (!i.mainKey) {
      skipped++
      continue
    }
    const cat = cats.get(i.categoryId)
    const sub = cat?.children.find((s) => s.id === i.subcategoryId)
    rows.push({
      name: i.name,
      category: cat ? seedName(cat) : '',
      subcategory: sub ? seedName(sub) : null,
      seasons: i.seasons,
      tags: i.tagIds.flatMap((t) => tags.get(t) ?? []),
      size: i.size,
      location: i.locationId ? (locs.get(i.locationId) ?? null) : null,
      brand: i.brand,
      colors: [...i.palette, ...i.colorIds.flatMap((c) => cols.get(c) ?? [])],
      notes: i.notes,
      favorite: i.favorite,
    })
    keys.push(i.mainKey)
  }
  return { rows, keys, skipped }
}

export function backupSource(w: WardrobeData, now: Date): BackupSource {
  const doc = (d: NonNullable<WardrobeData['outfits'][number]['draft']> | null): VersionSource | null =>
    d && { meta: d.meta, composition: d.composition, updatedAt: d.updatedAt, publishedAt: d.publishedAt }
  const assetOf = (i: Item) => (i.mainKey ? (w.assets.get(i.mainKey) ?? null) : null)
  const assets = [...new Map([...w.assets.values()].map((a) => [a.id, a])).values()]
  return {
    exportedAt: now.toISOString(),
    settings: w.settings,
    categories: w.taxonomy.map((c) => ({ id: c.id, seedKey: c.seedKey, label: c.label, rank: c.rank })),
    subcategories: w.taxonomy.flatMap((c) =>
      c.children.map((s) => ({ id: s.id, parentId: c.id, seedKey: s.seedKey, label: s.label, rank: s.rank })),
    ),
    locations: w.locations.map((l) => ({ id: l.id, label: l.label })),
    colors: w.colors.map((c) => ({ id: c.id, label: c.label, hex: c.hex })),
    tags: w.tags.map((t) => ({ id: t.id, label: t.label })),
    assets: assets.map((a) => ({
      id: a.id,
      width: a.width,
      height: a.height,
      bytes: a.bytes,
      hasAlpha: a.hasAlpha,
      sha256: '',
    })),
    garments: w.items.map((i) => ({
      id: i.id,
      name: i.name,
      categoryId: i.categoryId,
      subcategoryId: i.subcategoryId,
      assetId: assetOf(i)?.id ?? null,
      size: i.size,
      brand: i.brand,
      locationId: i.locationId,
      seasons: i.seasons,
      notes: i.notes,
      favorite: i.favorite,
      archived: i.archivedAt !== null,
      createdAt: i.createdAt,
      tagIds: i.tagIds,
      colorIds: i.colorIds,
      palette: i.palette,
    })),
    outfits: w.outfits.map((o) => ({ id: o.id, published: doc(o.published), draft: doc(o.draft) })),
  }
}

export function useBackup() {
  const [state, setState] = useState<BackupState>(INITIAL)
  const urls = useRef<string[]>([])
  useEffect(
    () => () => {
      urls.current.forEach((u) => URL.revokeObjectURL(u))
    },
    [],
  )
  const publish = async (kind: ExportKind, files: { name: string; bytes: Uint8Array }[], skipped: number) => {
    const made: Download[] = files.map((f) => {
      const url = URL.createObjectURL(
        new Blob([f.bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }),
      )
      urls.current.push(url)
      return { name: f.name, url, bytes: f.bytes.length }
    })
    setState((p) => ({
      ...p,
      busy: null,
      progress: null,
      results: { ...p.results, [kind]: { files: made, skipped } },
    }))
  }
  const run = useCallback(async (kind: ExportKind, work: () => Promise<void>) => {
    setState((p) => ({ ...p, busy: kind, error: null, progress: null }))
    try {
      await work()
    } catch (e) {
      setState((p) => ({
        ...p,
        busy: null,
        progress: null,
        error: (e as { code?: string }).code ?? 'failed',
      }))
    }
  }, [])
  const tick = (total: number) => {
    let done = 0
    return () => setState((p) => ({ ...p, progress: { done: ++done, total } }))
  }

  const garments = useCallback(
    () =>
      run('garments', async () => {
        const w = await readWardrobe(getClient())
        const { rows, keys, skipped } = garmentRows(w)
        const step = tick(keys.length)
        const images = await mapLimit(keys, 3, async (k) => {
          const b = await fetchBytes(k)
          step()
          return b
        })
        const zips = garmentZips(rows.map((r, i) => ({ ...r, image: images[i]! })))
        const out = []
        for (const z of zips) out.push({ name: z.name, bytes: await zipInWorker(z.files) })
        await publish('garments', out, skipped)
      }),
    [run],
  )

  const outfits = useCallback(
    () =>
      run('outfits', async () => {
        const w = await readWardrobe(getClient())
        const tags = new Map(w.tags.map((t) => [t.id, t.label]))
        const pubs = w.outfits.flatMap((o) => (o.published ? [o.published] : []))
        const withImage = pubs.filter((p) => p.previewKey)
        const step = tick(withImage.length)
        const images = await mapLimit(withImage, 3, async (p) => {
          const b = await fetchBytes(p.previewKey!)
          step()
          return b
        })
        const list: ExportOutfit[] = withImage.map((p, i) => ({
          title: p.meta.title,
          description: p.meta.description,
          mood: p.meta.mood,
          occasion: p.meta.occasion,
          seasons: p.meta.seasons,
          favorite: p.meta.favorite,
          tags: p.meta.tagIds.flatMap((t) => tags.get(t) ?? []),
          publishedAt: p.publishedAt,
          outdated: p.previewStale,
          image: images[i]!,
        }))
        const z = outfitZip(list)
        await publish(
          'outfits',
          [{ name: z.name, bytes: await zipInWorker(z.files) }],
          pubs.length - withImage.length,
        )
      }),
    [run],
  )

  const backup = useCallback(
    () =>
      run('backup', async () => {
        const now = new Date()
        const w = await readWardrobe(getClient())
        const src = backupSource(w, now)
        const assets = [...new Map([...w.assets.values()].map((a) => [a.id, a])).values()]
        const step = tick(assets.length)
        const bytes = await mapLimit(assets, 3, async (a) => {
          const b = await fetchBytes(a.mainKey)
          step()
          return b
        })
        const hashes = await Promise.all(bytes.map((b) => sha256Hex(b)))
        src.assets = src.assets.map((a, i) => ({ ...a, sha256: hashes[i]!, bytes: bytes[i]!.length }))
        const file = buildBackup(src) // validated by the shared schema before anything is written
        const json = new TextEncoder().encode(JSON.stringify(file, null, 2))
        const files: ZipFile[] = [{ path: 'backup.json', bytes: json }]
        const sums = [{ path: 'backup.json', sha256: await sha256Hex(json) }]
        file.assets.forEach((a, i) => {
          files.push({ path: a.path, bytes: bytes[i]! })
          sums.push({ path: a.path, sha256: a.sha256 })
        })
        files.push({ path: 'checksums.txt', bytes: new TextEncoder().encode(checksums(sums)) })
        await publish(
          'backup',
          [
            {
              name: `smart-wardrobe-backup-${now.toISOString().slice(0, 10)}.zip`,
              bytes: await zipInWorker(files),
            },
          ],
          0,
        )
      }),
    [run],
  )
  return { state, garments, outfits, backup }
}
