import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { addLayer, emptyComposition } from '@smart-wardrobe/domain'
import { afterAll, describe, expect, it } from 'vitest'
import {
  EMPTY_META,
  getOutfit,
  listOutfits,
  publishOutfit,
  refreshPreview,
  saveDraft,
  uploadOutfitPreview,
  UploadFailure,
} from './index'
import { lossless } from './upload/fixtures'
import { MAIN, THUMB, member, pool, usage } from './upload/harness'

afterAll(() => pool.end())

const FN = `${process.env.VITE_SUPABASE_URL}/functions/v1`
const service = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
})
type M = Awaited<ReturnType<typeof member>>
const PMAIN = lossless({ w: 600, h: 450, alpha: true, bytes: 3000 })
const PTHUMB = lossless({ w: 200, h: 150, alpha: true, bytes: 700 })
const PBYTES = PMAIN.length + PTHUMB.length

const token = async (m: M) => (await m.client.auth.getSession()).data.session!.access_token
async function newItem(m: M): Promise<string> {
  const f = new FormData()
  f.set('main', new Blob([MAIN as Uint8Array<ArrayBuffer>], { type: 'image/webp' }), 'main.webp')
  f.set('thumb', new Blob([THUMB as Uint8Array<ArrayBuffer>], { type: 'image/webp' }), 'thumb.webp')
  f.set('operation_key', randomUUID())
  f.set('source_hash', randomUUID().replaceAll('-', '').padEnd(64, '0'))
  f.set('category_id', m.category)
  const r = await fetch(`${FN}/upload-image`, {
    method: 'POST',
    body: f,
    headers: { Authorization: `Bearer ${await token(m)}` },
  })
  return ((await r.json()) as { itemId: string }).itemId
}
async function replaceImage(m: M, item: string) {
  const f = new FormData()
  f.set('main', new Blob([MAIN as Uint8Array<ArrayBuffer>], { type: 'image/webp' }), 'main.webp')
  f.set('thumb', new Blob([THUMB as Uint8Array<ArrayBuffer>], { type: 'image/webp' }), 'thumb.webp')
  f.set('operation_key', randomUUID())
  f.set('source_hash', 'e'.repeat(64))
  f.set('item_id', item)
  const r = await fetch(`${FN}/upload-image`, {
    method: 'POST',
    body: f,
    headers: { Authorization: `Bearer ${await token(m)}` },
  })
  expect(r.status).toBe(200)
}
const place = { centerX: 0.5, centerY: 0.5, width: 0.4, height: 0.4, rotation: 0, flipX: false }
async function draftOf(m: M, ids: string[], title: string | null = 'Look') {
  const id = randomUUID()
  const composition = ids.reduce((c, g) => addLayer(c, g, place), emptyComposition())
  const rev = await saveDraft(m.client, {
    id,
    op: randomUUID(),
    expected: 0,
    composition,
    meta: { ...EMPTY_META, title },
  })
  return { id, rev, composition }
}
const preview = (m: M, id: string, revision: number, op = randomUUID()) =>
  uploadOutfitPreview(m.client, {
    operationKey: op,
    outfitId: id,
    revision,
    renderer: 1,
    main: PMAIN,
    thumb: PTHUMB,
  }).then((r) => ({ ...r, op }))
const runCleanup = () =>
  fetch(`${FN}/cleanup-reservations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
  })
const exists = async (key: string) => !(await service.storage.from('wardrobe').download(key)).error

describe('publishing through the real upload function', () => {
  it('stores the preview privately, charges bytes but no item, and publishes atomically', async () => {
    const m = await member('pub-ok', { items: 5 })
    const items = [await newItem(m), await newItem(m)]
    const before = await usage(m.id)
    const d = await draftOf(m, items)
    const p = await preview(m, d.id, d.rev)
    const mid = await usage(m.id)
    expect(mid.item_count).toBe(before.item_count)
    expect(Number(mid.stored_bytes) - Number(before.stored_bytes)).toBe(PBYTES)

    const rev = await publishOutfit(m.client, d.id, d.rev, p.op)
    expect(rev).toBe(d.rev + 1)
    const got = await getOutfit(m.client, d.id)
    expect(got!.draft).toBeNull()
    expect(got!.published!.meta.title).toBe('Look')
    const key = got!.published!.previewKey!
    const dl = await m.client.storage.from('wardrobe').download(key)
    expect(dl.error).toBeNull()
    expect((await dl.data!.arrayBuffer()).byteLength).toBe(PMAIN.length)
    const other = await member('pub-other')
    expect((await other.client.storage.from('wardrobe').download(key)).error).not.toBeNull() // private to the owner
    const { rows } = await pool.query('select outfit_count from public.usage where user_id = $1', [m.id])
    expect(rows[0].outfit_count).toBe(1)
    expect(await publishOutfit(m.client, d.id, d.rev, p.op)).toBe(rev) // a lost answer can be asked again
  })

  it('refuses a publication whose garment image was replaced after the preview, and keeps the draft', async () => {
    const m = await member('pub-race', { items: 5 })
    const items = [await newItem(m), await newItem(m)]
    const d = await draftOf(m, items)
    const p = await preview(m, d.id, d.rev)
    await replaceImage(m, items[1]!)
    await expect(publishOutfit(m.client, d.id, d.rev, p.op)).rejects.toMatchObject({ code: 'conflict' })
    const got = await getOutfit(m.client, d.id)
    expect(got!.published).toBeNull()
    expect(got!.draft).not.toBeNull()
    // a new preview of the same draft then works
    const p2 = await preview(m, d.id, d.rev)
    expect(await publishOutfit(m.client, d.id, d.rev, p2.op)).toBe(d.rev + 1)
  })

  it('refuses a preview for an outdated draft, an oversize picture and a missing name', async () => {
    const m = await member('pub-rules', { items: 5 })
    const items = [await newItem(m)]
    const d = await draftOf(m, items)
    await expect(preview(m, d.id, d.rev + 5)).rejects.toMatchObject({ code: 'stale' })
    const big = uploadOutfitPreview(m.client, {
      operationKey: randomUUID(),
      outfitId: d.id,
      revision: d.rev,
      renderer: 1,
      main: MAIN,
      thumb: THUMB,
    })
    await expect(big).rejects.toBeInstanceOf(UploadFailure)
    await expect(big).rejects.toMatchObject({ code: 'invalid_image' })
    const unnamed = await draftOf(m, items, null)
    const p = await preview(m, unnamed.id, unnamed.rev)
    await expect(publishOutfit(m.client, unnamed.id, unnamed.rev, p.op)).rejects.toMatchObject({
      code: 'name_required',
    })
    const stale = await draftOf(m, items)
    const ps = await preview(m, stale.id, stale.rev)
    await saveDraft(m.client, {
      id: stale.id,
      op: randomUUID(),
      expected: stale.rev,
      composition: stale.composition,
      meta: { ...EMPTY_META, title: 'Changed' },
    })
    await expect(publishOutfit(m.client, stale.id, stale.rev, ps.op)).rejects.toMatchObject({ code: 'stale' })
  })

  it('refuses a preview from a renderer version the server no longer accepts', async () => {
    const m = await member('pub-renderer', { items: 5 })
    const d = await draftOf(m, [await newItem(m)])
    await expect(
      uploadOutfitPreview(m.client, {
        operationKey: randomUUID(),
        outfitId: d.id,
        revision: d.rev,
        renderer: 2,
        main: PMAIN,
        thumb: PTHUMB,
      }),
    ).rejects.toMatchObject({ code: 'renderer_outdated' })
    expect(Number((await usage(m.id)).reserved_bytes)).toBe(0)
  })

  it('previews respect the owner byte limit and leave nothing staged when refused', async () => {
    const m = await member('pub-quota', { items: 5 })
    const items = [await newItem(m)]
    const d = await draftOf(m, items)
    const u = await usage(m.id)
    await pool.query('update public.user_quotas set max_bytes = $2 where user_id = $1', [
      m.id,
      Number(u.stored_bytes) + 10,
    ])
    await expect(preview(m, d.id, d.rev)).rejects.toMatchObject({ code: 'byte_limit' })
    expect(Number((await usage(m.id)).reserved_bytes)).toBe(0)
  })

  it('republishing removes the old preview objects and releases the shared bytes', async () => {
    const m = await member('pub-again', { items: 5 })
    const items = [await newItem(m)]
    const d = await draftOf(m, items)
    const p1 = await preview(m, d.id, d.rev)
    const r1 = await publishOutfit(m.client, d.id, d.rev, p1.op)
    const oldKey = (await getOutfit(m.client, d.id))!.published!.previewKey!
    expect(await exists(oldKey)).toBe(true)
    const r2 = await saveDraft(m.client, {
      id: d.id,
      op: randomUUID(),
      expected: r1,
      composition: d.composition,
      meta: { ...EMPTY_META, title: 'Look 2' },
    })
    const p2 = await preview(m, d.id, r2)
    await publishOutfit(m.client, d.id, r2, p2.op)
    const stored = Number((await usage(m.id)).stored_bytes)
    await runCleanup()
    expect(await exists(oldKey)).toBe(false)
    expect(await exists((await getOutfit(m.client, d.id))!.published!.previewKey!)).toBe(true)
    expect(Number((await usage(m.id)).stored_bytes)).toBe(stored)
    const { rows } = await pool.query('select outfit_count from public.usage where user_id = $1', [m.id])
    expect(rows[0].outfit_count).toBe(1)
  })
})

describe('refreshing the preview of a publication', () => {
  it('a replaced garment image makes the preview stale; a new preview fixes it without republishing', async () => {
    const m = await member('pub-refresh', { items: 5 })
    const item = await newItem(m)
    const d = await draftOf(m, [item])
    const first = await preview(m, d.id, d.rev)
    const rev = await publishOutfit(m.client, d.id, d.rev, first.op)
    const at = (await listOutfits(m.client, 'published', null, null, 10)).items[0]!
    expect(at.previewStale).toBe(false)
    const publishedAt = (
      await pool.query(
        'select published_at::text as t from public.outfit_versions where outfit = $1 and kind = $2',
        [d.id, 'published'],
      )
    ).rows[0].t

    await replaceImage(m, item)
    expect((await listOutfits(m.client, 'published', null, null, 10)).items[0]!.previewStale).toBe(true)

    // the draft moves on while the preview is being made: that must not matter
    await saveDraft(m.client, {
      id: d.id,
      op: randomUUID(),
      expected: rev,
      composition: d.composition,
      meta: { ...EMPTY_META, title: 'Edited' },
    })

    const op = randomUUID()
    await uploadOutfitPreview(m.client, {
      operationKey: op,
      outfitId: d.id,
      revision: rev,
      renderer: 1,
      main: PMAIN,
      thumb: PTHUMB,
      target: 'published',
    })
    const publishedNow = (await getOutfit(m.client, d.id))!.published!.publishedAt!
    // a preview drawn for another publication time is refused, whatever the garments
    await expect(refreshPreview(m.client, d.id, op, '2000-01-01T00:00:00Z')).rejects.toMatchObject({
      code: 'conflict',
    })
    await refreshPreview(m.client, d.id, op, publishedNow)
    await refreshPreview(m.client, d.id, op, publishedNow) // a retry after a lost answer
    const card = (await listOutfits(m.client, 'published', null, null, 10)).items[0]!
    expect(card.previewStale).toBe(false)
    expect(card.previewThumbKey).not.toBe(at.previewThumbKey)
    const after = (
      await pool.query(
        'select published_at::text as t from public.outfit_versions where outfit = $1 and kind = $2',
        [d.id, 'published'],
      )
    ).rows[0].t
    expect(after).toBe(publishedAt)
    expect((await getOutfit(m.client, d.id))!.draft!.meta.title).toBe('Edited')
    // the first preview is retired and, once cleanup runs, its objects are gone
    expect((await runCleanup()).status).toBe(200)
    expect(await exists(at.previewThumbKey!)).toBe(false)
    expect(await exists(card.previewThumbKey!)).toBe(true)
  })

  it('a preview made for the draft cannot refresh a publication, and the other way round', async () => {
    const m = await member('pub-refresh2', { items: 5 })
    const item = await newItem(m)
    const d = await draftOf(m, [item])
    const first = await preview(m, d.id, d.rev)
    await publishOutfit(m.client, d.id, d.rev, first.op)
    const pat = (await getOutfit(m.client, d.id))!.published!.publishedAt!
    await expect(refreshPreview(m.client, d.id, first.op, pat)).rejects.toMatchObject({ code: 'conflict' })
    const op = randomUUID()
    await uploadOutfitPreview(m.client, {
      operationKey: op,
      outfitId: d.id,
      revision: 1,
      renderer: 1,
      main: PMAIN,
      thumb: PTHUMB,
      target: 'published',
    })
    const d2 = await draftOf(m, [item], 'Other')
    await expect(publishOutfit(m.client, d2.id, d2.rev, op)).rejects.toMatchObject({ code: 'conflict' })
  })
})
