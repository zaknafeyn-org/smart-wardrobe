import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { cleanupAssets, cleanupExpired, uploadImage } from '../../../supabase/functions/_shared/upload'
import { lossless } from './upload/fixtures'
import {
  expire,
  FaultyStore,
  globalCap,
  itemCount,
  MAIN,
  member,
  pgAssets,
  pgDb,
  pool,
  request,
  sha256Hex,
  stateOf,
  THUMB,
  usage,
} from './upload/harness'

afterAll(() => pool.end())

const FN = `${process.env.VITE_SUPABASE_URL}/functions/v1`
const service = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
})
type M = Awaited<ReturnType<typeof member>>
const SMALL_MAIN = lossless({ w: 400, h: 300, alpha: true, bytes: 1500 })
const SMALL_THUMB = lossless({ w: 128, h: 96, alpha: true, bytes: 400 })
const BIG_MAIN = lossless({ w: 1200, h: 900, alpha: true, bytes: 30000 })
const OLD = MAIN.length + THUMB.length
const NEW = SMALL_MAIN.length + SMALL_THUMB.length

const token = async (m: M) => (await m.client.auth.getSession()).data.session!.access_token
const form = (m: M, o: { item?: string; main?: Uint8Array; thumb?: Uint8Array; op?: string } = {}) => {
  const f = new FormData()
  f.set('main', new Blob([(o.main ?? MAIN) as Uint8Array<ArrayBuffer>], { type: 'image/webp' }), 'main.webp')
  f.set(
    'thumb',
    new Blob([(o.thumb ?? THUMB) as Uint8Array<ArrayBuffer>], { type: 'image/webp' }),
    'thumb.webp',
  )
  f.set('operation_key', o.op ?? randomUUID())
  f.set('source_hash', 'e'.repeat(64))
  if (o.item) f.set('item_id', o.item)
  else f.set('category_id', m.category)
  return f
}
const post = async (m: M, body: FormData) =>
  fetch(`${FN}/upload-image`, {
    method: 'POST',
    body,
    headers: { Authorization: `Bearer ${await token(m)}` },
  }).then(async (r) => ({ status: r.status, body: (await r.json()) as Record<string, unknown> }))
const runCleanup = () =>
  fetch(`${FN}/cleanup-reservations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
  }).then((r) => r.json())
const exists = async (key: string) => {
  const slash = key.lastIndexOf('/')
  const { data } = await service.storage.from('wardrobe').list(key.slice(0, slash))
  return !!data?.some((o) => o.name === key.slice(slash + 1))
}
// Cleanup is global: earlier tests may have left work behind, so each test starts from a drained queue.
beforeEach(async () => {
  await pool.query(
    "update public.reservations set expires_at = now() - interval '1 minute' where state = 'reserved'",
  )
  await pool.query("update public.image_assets set delete_lease_until = null where state = 'pending_delete'")
  await runCleanup()
  await runCleanup()
})

describe('replacing an image through the real handler', () => {
  it('keeps the item id and fields, swaps the image, charges the difference and deletes the old objects after cleanup', async () => {
    const m = await member('rp-ok', { items: 3 })
    const created = await post(m, form(m))
    expect(created.status).toBe(200)
    const itemId = created.body.itemId as string
    const old = (
      await pool.query('select main_key, thumb_key from public.image_assets where owner = $1', [m.id])
    ).rows[0]
    const globalBefore = Number((await globalCap()).stored_bytes)

    const r = await post(m, form(m, { item: itemId, main: SMALL_MAIN, thumb: SMALL_THUMB }))
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ itemId, replayed: false }) // the same id
    expect(await itemCount(m.id)).toBe(1)
    expect(await usage(m.id)).toEqual({
      item_count: 1,
      stored_bytes: NEW,
      reserved_items: 0,
      reserved_bytes: 0,
    })
    // both versions coexist physically until the old objects are confirmed deleted
    expect(Number((await globalCap()).stored_bytes) - globalBefore).toBe(NEW)
    expect(await exists(old.main_key)).toBe(true)
    const row = (await pool.query('select image_id, name from public.clothing_items where id = $1', [itemId]))
      .rows[0]
    expect(row.image_id).toBe(r.body.assetId)

    const swept = await runCleanup()
    expect(swept.assets.released).toBeGreaterThanOrEqual(1)
    expect(await exists(old.main_key)).toBe(false)
    expect(await exists(old.thumb_key)).toBe(false)
    expect(Number((await globalCap()).stored_bytes) - globalBefore).toBe(NEW - OLD)
    const { data: blob, error } = await m.client.storage
      .from('wardrobe')
      .download(
        (await pool.query('select thumb_key from public.image_assets where owner = $1', [m.id])).rows[0]
          .thumb_key,
      )
    expect(error).toBeNull()
    expect(blob!.size).toBe(SMALL_THUMB.length) // the new image is served
  })

  it('a replay of the same operation is a no-op; the same key for another item is refused', async () => {
    const m = await member('rp-replay', { items: 3 })
    const a = (await post(m, form(m))).body.itemId as string
    const b = (await post(m, form(m))).body.itemId as string
    const op = randomUUID()
    const first = await post(m, form(m, { item: a, op, main: SMALL_MAIN, thumb: SMALL_THUMB }))
    const again = await post(m, form(m, { item: a, op, main: SMALL_MAIN, thumb: SMALL_THUMB }))
    expect(first.status).toBe(200)
    expect(again.body).toMatchObject({ itemId: a, replayed: true })
    expect((await usage(m.id)).stored_bytes).toBe(OLD + NEW)
    expect((await post(m, form(m, { item: b, op, main: SMALL_MAIN, thumb: SMALL_THUMB }))).status).toBe(409)
  })

  it('over the byte limit a smaller replacement succeeds and a larger one is refused with a stable reason', async () => {
    const m = await member('rp-limit', { items: 3 })
    const itemId = (await post(m, form(m))).body.itemId as string
    await pool.query('update public.user_quotas set max_bytes = $2 where user_id = $1', [m.id, OLD - 1000]) // now over the limit
    const bigger = await post(m, form(m, { item: itemId, main: BIG_MAIN }))
    expect(bigger).toMatchObject({ status: 409, body: { error: 'byte_limit' } })
    expect((await usage(m.id)).stored_bytes).toBe(OLD)
    const smaller = await post(m, form(m, { item: itemId, main: SMALL_MAIN, thumb: SMALL_THUMB }))
    expect(smaller.status).toBe(200)
    expect((await usage(m.id)).stored_bytes).toBe(NEW)
  })

  it('refuses foreign, unknown and malformed items without writing anything', async () => {
    const a = await member('rp-a', { items: 3 })
    const b = await member('rp-b', { items: 3 })
    const itemId = (await post(a, form(a))).body.itemId as string
    expect((await post(b, form(b, { item: itemId, main: SMALL_MAIN }))).status).toBe(404)
    expect((await post(b, form(b, { item: randomUUID(), main: SMALL_MAIN }))).status).toBe(404)
    expect((await post(b, form(b, { item: 'nope', main: SMALL_MAIN }))).status).toBe(400)
    expect(await usage(b.id)).toEqual({
      item_count: 0,
      stored_bytes: 0,
      reserved_items: 0,
      reserved_bytes: 0,
    })
    expect((await usage(a.id)).stored_bytes).toBe(OLD)
  })
})

describe('races and crashes', () => {
  const deps = (store: FaultyStore) => ({ db: pgDb, store, sha256Hex })

  it('two simultaneous replacements: exactly one wins, the loser conflicts and its staged objects are cleaned up', async () => {
    const m = await member('rp-race', { items: 3 })
    const store = new FaultyStore()
    const created = await uploadImage(deps(store), request(m))
    const itemId = created.item_id!
    const opA = randomUUID()
    const opB = randomUUID()
    // Both replacements reserve against the same current asset before either finalizes: a true race.
    const fin = (op: string, main: number, thumb: number) => ({
      uid: m.id,
      opKey: op,
      mainBytes: main,
      thumbBytes: thumb,
      width: 400,
      height: 300,
      thumbWidth: 128,
      thumbHeight: 96,
      hasAlpha: true,
      sourceHash: 'd'.repeat(64),
      encodedHash: 'e'.repeat(64),
    })
    const resA = await pgDb.reserveReplacement(m.id, opA, itemId, SMALL_MAIN.length, SMALL_THUMB.length)
    const resB = await pgDb.reserveReplacement(m.id, opB, itemId, SMALL_MAIN.length + 10, SMALL_THUMB.length)
    await store.put(resA.main_key, SMALL_MAIN)
    await store.put(resB.main_key, SMALL_MAIN)
    const results = await Promise.allSettled([
      pgDb.finalizeReplacement(fin(opA, SMALL_MAIN.length, SMALL_THUMB.length)),
      pgDb.finalizeReplacement(fin(opB, SMALL_MAIN.length + 10, SMALL_THUMB.length)),
    ])
    const ok = results.filter((r) => r.status === 'fulfilled')
    const bad = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[]
    expect(ok).toHaveLength(1)
    expect(bad).toHaveLength(1)
    expect((bad[0]!.reason as { code: string }).code).toBe('conflict')
    expect(await itemCount(m.id)).toBe(1)
    expect(
      (await pool.query('select count(*)::int c from public.clothing_items where owner = $1', [m.id])).rows[0]
        .c,
    ).toBe(1)
    // the loser's reservation still holds staging capacity until expiry cleanup frees it
    const loserOp = results[0]!.status === 'rejected' ? opA : opB
    expect(await stateOf(m.id, loserOp)).toBe('reserved')
    expect((await usage(m.id)).reserved_bytes).toBeGreaterThan(0)
    // the loser's key must not be usable as a new upload (that would skip the item limit and mis-charge bytes)
    const before = await usage(m.id)
    const sneaky = await uploadImage(
      deps(store),
      request(m, loserOp, { main: SMALL_MAIN, thumb: SMALL_THUMB }),
    ).catch((e: { code: string }) => e.code)
    expect(sneaky).toBe('operation_conflict')
    expect(await itemCount(m.id)).toBe(1)
    expect(await usage(m.id)).toEqual(before)
    await expire(m.id)
    await cleanupExpired({ db: pgDb, store })
    expect((await usage(m.id)).reserved_bytes).toBe(0)
    expect(await stateOf(m.id, loserOp)).toBe('released')
  })

  it('a crash after finalize but before the old objects are deleted keeps global capacity charged until deletion is confirmed', async () => {
    const m = await member('rp-crash', { items: 3 })
    const store = new FaultyStore()
    const itemId = (await uploadImage(deps(store), request(m))).item_id!
    await uploadImage(
      deps(store),
      request(m, randomUUID(), { replaceItemId: itemId, main: SMALL_MAIN, thumb: SMALL_THUMB }),
    )
    const g0 = Number((await globalCap()).stored_bytes)
    store.failRemove = true // the cleaner dies mid-run
    expect(await cleanupAssets({ db: pgAssets, store })).toMatchObject({ released: 0, failed: 1 })
    expect(Number((await globalCap()).stored_bytes)).toBe(g0)
    store.failRemove = false
    store.lieOnRemove = true // the Storage API says it deleted but the objects are still there
    await pool.query(
      "update public.image_assets set delete_lease_until = null where owner = $1 and state = 'pending_delete'",
      [m.id],
    )
    expect(await cleanupAssets({ db: pgAssets, store })).toMatchObject({ released: 0, failed: 1 })
    expect(Number((await globalCap()).stored_bytes)).toBe(g0)
    store.lieOnRemove = false
    await pool.query(
      "update public.image_assets set delete_lease_until = null where owner = $1 and state = 'pending_delete'",
      [m.id],
    )
    expect(await cleanupAssets({ db: pgAssets, store })).toMatchObject({ released: 1, failed: 0 })
    expect(Number((await globalCap()).stored_bytes)).toBe(g0 - OLD)
    expect(
      (
        await pool.query(
          "select count(*)::int c from public.image_assets where owner = $1 and state = 'pending_delete'",
          [m.id],
        )
      ).rows[0].c,
    ).toBe(0)
  })
})
