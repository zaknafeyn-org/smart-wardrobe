import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { buildBackup, buildZip, type BackupSource } from './export'
import {
  dictionaryDoc,
  extractAsset,
  garmentDoc,
  openBackup,
  outfitDoc,
  planDictionaries,
  planRestore,
  restoreKey,
  shortfall,
  type DictKind,
  type Existing,
} from './restore'
import { TransferError } from './csv'

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
/** A minimal valid WebP-looking file; the signature is all the reader checks besides size and hash. */
const webp = (n: number) => {
  const b = new Uint8Array(24)
  b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
  b[20] = n
  return b
}
const IMG = webp(1)

const ver = (ids: string[], title = 'Look') => ({
  meta: {
    title,
    description: null,
    mood: null,
    occasion: null,
    seasons: [],
    favorite: false,
    tagIds: ['t-1'],
  },
  composition: {
    schemaVersion: 1 as const,
    aspectRatio: '4:5' as const,
    background: null,
    items: ids.map((clothingId, i) => ({
      clothingId,
      centerX: 0.5,
      centerY: 0.5,
      width: 0.5,
      height: 0.5,
      rotation: 0,
      flipX: false,
      zIndex: i,
    })),
  },
  updatedAt: '2026-02-01T00:00:00Z',
  publishedAt: null,
})
const source = (): BackupSource => ({
  exportedAt: '2026-12-27T10:00:00Z',
  settings: {
    locale: 'en',
    theme: 'system',
    borders: true,
    cardMode: 'image',
    columnsPhone: 2,
    columnsTablet: 3,
    columnsDesktop: 4,
    batchSize: 25,
  },
  categories: [
    { id: 'c-1', seedKey: 'tops', label: null, rank: 0 },
    { id: 'c-2', seedKey: null, label: 'Capes', rank: 1 },
  ],
  subcategories: [
    { id: 's-1', parentId: 'c-1', seedKey: 'shirts', label: null, rank: 0 },
    { id: 's-2', parentId: 'c-2', seedKey: null, label: 'Short', rank: 0 },
  ],
  locations: [{ id: 'l-1', label: 'Home' }],
  colors: [{ id: 'k-1', label: 'Teal', hex: '#008080' }],
  tags: [{ id: 't-1', label: 'office' }],
  assets: [{ id: 'a-1', width: 4, height: 4, bytes: IMG.length, hasAlpha: false, sha256: sha(IMG) }],
  garments: [
    {
      id: 'g-1',
      name: 'Shirt',
      categoryId: 'c-1',
      subcategoryId: 's-1',
      assetId: 'a-1',
      size: 'M',
      brand: null,
      locationId: 'l-1',
      seasons: ['summer'],
      notes: null,
      favorite: false,
      archived: false,
      createdAt: '2026-01-01T00:00:00Z',
      tagIds: ['t-1'],
      colorIds: ['k-1'],
      palette: ['white'],
    },
    {
      id: 'g-2',
      name: 'No picture',
      categoryId: 'c-1',
      subcategoryId: null,
      assetId: null,
      size: null,
      brand: null,
      locationId: null,
      seasons: [],
      notes: null,
      favorite: false,
      archived: true,
      createdAt: '2026-01-01T00:00:00Z',
      tagIds: [],
      colorIds: [],
      palette: [],
    },
  ],
  outfits: [
    { id: 'o-1', published: ver(['g-1']), draft: null },
    { id: 'o-2', published: null, draft: ver(['g-1', 'g-2']) },
  ],
})
const zipOf = (
  mutate?: (j: Record<string, unknown>) => void,
  files: { path: string; bytes: Uint8Array }[] = [{ path: 'assets/a1.webp', bytes: IMG }],
) => {
  const backup = buildBackup(source()) as unknown as Record<string, unknown>
  mutate?.(backup)
  const json = new TextEncoder().encode(JSON.stringify(backup))
  return buildZip([
    { path: 'backup.json', bytes: json },
    ...files,
    { path: 'checksums.txt', bytes: new TextEncoder().encode(`${sha(json)}  backup.json\n`) },
  ])
}

describe('openBackup', () => {
  it('reads a valid backup and names it by the hash of backup.json', async () => {
    const o = await openBackup(zipOf())
    expect(o.backup.garments).toHaveLength(2)
    expect(o.hash).toMatch(/^[0-9a-f]{64}$/)
    expect((await openBackup(zipOf())).hash).toBe(o.hash)
  })
  it('refuses, before anything is written, what it cannot trust', async () => {
    const code = async (p: Promise<unknown>) => ((await p.catch((e) => e)) as TransferError).code
    expect(await code(openBackup(buildBackupZipWithout('backup.json')))).toBe('backup_missing')
    expect(await code(openBackup(zipOf((j) => (j.version = 2))))).toBe('unsupported_version')
    expect(await code(openBackup(zipOf((j) => (j.format = 'other'))))).toBe('backup_invalid')
    expect(
      await code(
        openBackup(zipOf((j) => ((j.garments as { categoryId: string }[])[0]!.categoryId = 'nope'))),
      ),
    ).toBe('backup_refs')
    expect(await code(openBackup(zipOf(undefined, [])))).toBe('asset_missing')
    // a backup.json changed after its checksum was written
    const json = new TextEncoder().encode(JSON.stringify(buildBackup(source())))
    const tampered = buildZip([
      { path: 'backup.json', bytes: json },
      { path: 'assets/a1.webp', bytes: IMG },
      { path: 'checksums.txt', bytes: new TextEncoder().encode(`${'0'.repeat(64)}  backup.json\n`) },
    ])
    expect(await code(openBackup(tampered))).toBe('checksum_mismatch')
  })
  it('accepts a backup without a checksums file or without a line for backup.json', async () => {
    const json = new TextEncoder().encode(JSON.stringify(buildBackup(source())))
    expect(
      (
        await openBackup(
          buildZip([
            { path: 'backup.json', bytes: json },
            { path: 'assets/a1.webp', bytes: IMG },
          ]),
        )
      ).backup.assets,
    ).toHaveLength(1)
    const other = buildZip([
      { path: 'backup.json', bytes: json },
      { path: 'assets/a1.webp', bytes: IMG },
      { path: 'checksums.txt', bytes: new TextEncoder().encode(`${sha(IMG)}  assets/a1.webp\n`) },
    ])
    expect((await openBackup(other)).backup.assets).toHaveLength(1)
  })
})
const buildBackupZipWithout = (name: string) =>
  buildZip([{ path: 'other.txt', bytes: new TextEncoder().encode(name) }])

describe('extractAsset', () => {
  it('returns an asset only when its size, signature and hash are what the backup says', async () => {
    const zip = zipOf()
    const o = await openBackup(zip)
    const a = o.backup.assets[0]!
    expect(await extractAsset(zip, o.entries, a)).toEqual(IMG)
    const code = async (asset: typeof a, z = zip) =>
      ((await extractAsset(z, o.entries, asset).catch((e) => e)) as TransferError).code
    expect(await code({ ...a, sha256: 'f'.repeat(64) })).toBe('checksum_mismatch')
    expect(await code({ ...a, bytes: a.bytes + 1 })).toBe('checksum_mismatch')
    expect(await code({ ...a, path: 'assets/zz.webp' })).toBe('asset_missing')
    const notWebp = new Uint8Array(24).fill(7)
    const z2 = zipOf(undefined, [{ path: 'assets/a1.webp', bytes: notWebp }])
    const o2 = await openBackup(z2)
    expect(
      ((await extractAsset(z2, o2.entries, o2.backup.assets[0]!).catch((e) => e)) as TransferError).code,
    ).toBe('unexpected_format')
  })
})

describe('dictionaries', () => {
  const have = (): Existing => ({
    categories: [
      {
        id: 'X-tops',
        seedKey: 'tops',
        label: null,
        names: ['Tops'],
        children: [{ id: 'X-shirts', seedKey: 'shirts', label: null, names: ['Shirts'] }],
      },
      { id: 'X-capes', seedKey: null, label: 'capes', names: ['capes'], children: [] },
    ],
    tags: [{ id: 'X-office', label: ' Office ' }],
    locations: [],
    colors: [],
  })
  const seed = (k: string) => (k === 'tops' ? 'Tops' : 'Shirts')
  const taken = (): Record<DictKind, Set<string>> => ({
    category: new Set(['tops', 'capes']),
    subcategory: new Set(),
    tag: new Set(['office']),
    location: new Set(),
    color: new Set(),
  })
  const b = buildBackup(source())

  it('matches seeded entries by seed and everything else by normalized name, and offers nothing for the rest', () => {
    const e = planDictionaries(b, have(), seed)
    const by = (k: string, l: string) => e.find((x) => x.kind === k && x.label === l)!
    expect(by('category', 'Tops').existing).toBe('X-tops')
    expect(by('category', 'Capes').existing).toBe('X-capes')
    expect(by('subcategory', 'Shirts').existing).toBe('X-shirts')
    expect(by('subcategory', 'Short').existing).toBeNull()
    expect(by('tag', 'office').existing).toBe('X-office')
    expect(by('location', 'Home').existing).toBeNull()
    expect(by('color', 'Teal').hex).toBe('#008080')
  })
  it('reuses what the account has by default and never silently merges a different choice', () => {
    const e = planDictionaries(b, have(), seed)
    const d = dictionaryDoc(e, {}, taken()) as Record<
      string,
      { local: string; mapTo?: string; label?: string; parent?: string }[]
    >
    expect(d.categories).toEqual([
      { local: 'c1', mapTo: 'X-tops' },
      { local: 'c2', mapTo: 'X-capes' },
    ])
    expect(d.subcategories![0]).toMatchObject({ local: 's1', mapTo: 'X-shirts', parent: 'c1' })
    expect(d.subcategories![1]).toMatchObject({ local: 's2', label: 'Short', parent: 'c2' })
    expect(d.locations).toEqual([{ local: 'l1', label: 'Home' }])
    const renamed = dictionaryDoc(e, { 'tag:t1': 'rename', 'category:c2': 'rename' }, taken()) as typeof d
    expect(renamed.tags![0]).toEqual({ local: 't1', label: 'office (restored)' })
    expect(renamed.categories![1]).toEqual({ local: 'c2', label: 'Capes (restored)' })
  })
  it('gives a renamed entry a free name and creates a subcategory under a category that is being created', () => {
    const e = planDictionaries(b, have(), seed)
    const t = taken()
    t.tag.add('office (restored)')
    const d = dictionaryDoc(e, { 'tag:t1': 'rename', 'category:c1': 'rename' }, t) as Record<
      string,
      { local: string; mapTo?: string; label?: string }[]
    >
    expect(d.tags![0]!.label).toBe('office (restored) 2')
    expect(d.categories![0]).toEqual({ local: 'c1', label: 'Tops (restored)' })
    expect(d.subcategories![0]).toMatchObject({ local: 's1', label: 'Shirts' }) // new parent, so new child under its own name
    expect(d.subcategories![0]!.mapTo).toBeUndefined()
  })
  it('trims long labels to the field limits', () => {
    const long = buildBackup({ ...source(), tags: [{ id: 't-1', label: 'x'.repeat(40) }] })
    const e = planDictionaries(long, { ...have(), tags: [{ id: 'T', label: 'x'.repeat(40) }] }, seed)
    const d = dictionaryDoc(e, { 'tag:t1': 'rename' }, taken()) as Record<string, { label?: string }[]>
    expect(d.tags![0]!.label).toHaveLength(40)
  })
})

describe('planning', () => {
  it('counts what will be restored and skips what cannot be, with the outfits that depend on it', () => {
    const p = planRestore(buildBackup(source()))
    expect(p).toMatchObject({
      garments: 1,
      archived: 0,
      withoutPicture: 1,
      outfits: 1,
      blockedOutfits: 1,
      publishedOutfits: 1,
      bytes: IMG.length,
    })
    expect([...p.skipGarments]).toEqual(['g2'])
    expect([...p.skipOutfits]).toEqual(['o2'])
  })
  it('compares the whole graph with the room before anything is written', () => {
    const c = planRestore(buildBackup(source()))
    expect(shortfall(c, { itemsLeft: 5, bytesLeft: 10_000, outfitsLeft: 5 })).toEqual([])
    expect(shortfall(c, { itemsLeft: 0, bytesLeft: 1, outfitsLeft: 0 })).toEqual([
      'items',
      'bytes',
      'outfits',
    ])
  })
  it('builds the server documents without ids of the old account', () => {
    const b = buildBackup(source())
    expect(garmentDoc(b.garments[0]!)).toMatchObject({
      name: 'Shirt',
      categoryId: 'c1',
      tagIds: ['t1'],
      palette: ['white'],
      archived: false,
    })
    const o = outfitDoc(b.outfits[0]!)
    expect(o.published?.composition.items[0]!.clothingId).toBe('g1')
    expect(o.draft).toBeNull()
  })
  it('derives one stable key per job and asset', async () => {
    const k = await restoreKey('job-1', 'a1')
    expect(k).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(await restoreKey('job-1', 'a1')).toBe(k)
    expect(await restoreKey('job-2', 'a1')).not.toBe(k)
  })
})
