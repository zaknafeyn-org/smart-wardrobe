import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { lossless, PNG } from './upload/fixtures'
import { BYTES, expire, itemCount, MAIN, member, pool, THUMB, usage } from './upload/harness'

afterAll(() => pool.end())

const FN = `${process.env.VITE_SUPABASE_URL}/functions/v1`
const service = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
})
type M = Awaited<ReturnType<typeof member>>

const token = async (m: M) => (await m.client.auth.getSession()).data.session!.access_token
const form = (
  m: M,
  o: { op?: string; main?: Uint8Array; thumb?: Uint8Array; category?: string; skipThumb?: boolean } = {},
) => {
  const f = new FormData()
  f.set('main', new Blob([(o.main ?? MAIN) as Uint8Array<ArrayBuffer>], { type: 'image/webp' }), 'main.webp')
  if (!o.skipThumb)
    f.set(
      'thumb',
      new Blob([(o.thumb ?? THUMB) as Uint8Array<ArrayBuffer>], { type: 'image/webp' }),
      'thumb.webp',
    )
  f.set('operation_key', o.op ?? randomUUID())
  f.set('source_hash', 'e'.repeat(64))
  f.set('category_id', o.category ?? m.category)
  f.set('subcategory_id', m.subcategory)
  f.set('name', 'Linen shirt')
  return f
}
const post = async (body: FormData, jwt: string | null) =>
  fetch(`${FN}/upload-image`, {
    method: 'POST',
    body,
    headers: jwt ? { Authorization: `Bearer ${jwt}` } : {},
  }).then(async (r) => ({ status: r.status, body: (await r.json()) as Record<string, unknown> }))

describe('upload-image function', () => {
  it('stores a verified image privately and creates the item', async () => {
    const m = await member('fn-ok', { items: 3 })
    const r = await post(form(m), await token(m))
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ replayed: false })
    expect(await usage(m.id)).toEqual({
      item_count: 1,
      stored_bytes: BYTES,
      reserved_items: 0,
      reserved_bytes: 0,
    })

    const { data: assets } = await m.client
      .from('image_assets')
      .select('main_key, thumb_key, has_alpha, width, height')
    expect(assets).toHaveLength(1)
    expect(assets![0]).toMatchObject({ has_alpha: true, width: 800, height: 600 })
    const { data: blob, error } = await m.client.storage.from('wardrobe').download(assets![0]!.main_key)
    expect(error).toBeNull()
    expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(MAIN) // what was stored is exactly what was verified

    const other = await member('fn-other')
    const denied = await other.client.storage.from('wardrobe').download(assets![0]!.main_key)
    expect(denied.error).not.toBeNull() // another member cannot read it
    expect((await other.client.from('image_assets').select('id')).data).toEqual([])
  })

  it('replays an operation without storing or charging twice', async () => {
    const m = await member('fn-replay', { items: 3 })
    const op = randomUUID()
    const jwt = await token(m)
    expect((await post(form(m, { op }), jwt)).body).toMatchObject({ replayed: false })
    const again = await post(form(m, { op }), jwt)
    expect(again).toMatchObject({ status: 200, body: { replayed: true } })
    expect(await itemCount(m.id)).toBe(1)
    expect((await usage(m.id)).stored_bytes).toBe(BYTES)
  })

  it('rejects unauthenticated and invalid callers before doing anything', async () => {
    const m = await member('fn-auth', { items: 3 })
    expect((await post(form(m), null)).status).toBe(401)
    expect((await post(form(m), 'not-a-jwt')).status).toBe(401)
    expect((await post(form(m), process.env.VITE_SUPABASE_PUBLISHABLE_KEY!)).status).toBe(401) // the anon key is not a user
    expect(await usage(m.id)).toMatchObject({ reserved_items: 0, item_count: 0 })
  })

  it('rejects bad payloads without reserving capacity', async () => {
    const m = await member('fn-bad', { items: 3 })
    const jwt = await token(m)
    const cases: [string, FormData, number, string][] = [
      ['png as main', form(m, { main: PNG }), 422, 'invalid_image'],
      ['truncated main', form(m, { main: MAIN.slice(0, 40) }), 422, 'invalid_image'],
      ['oversized dimensions', form(m, { main: lossless({ w: 4000, h: 10 }) }), 422, 'invalid_image'],
      ['missing thumbnail', form(m, { skipThumb: true }), 400, 'invalid_request'],
      ['foreign category', form(m, { category: randomUUID() }), 422, 'invalid_category'],
    ]
    for (const [label, body, status, error] of cases) {
      const r = await post(body, jwt)
      expect([label, r.status, r.body.error]).toEqual([label, status, error])
    }
    expect(await itemCount(m.id)).toBe(0)
    const { rows } = await pool.query(
      "select count(*)::int n from public.reservations where owner = $1 and state = 'committed'",
      [m.id],
    )
    expect(rows[0].n).toBe(0)
  })

  it('refuses a body over the cap before reading it', async () => {
    const m = await member('fn-big', { items: 3 })
    const big = new Uint8Array(900_000)
    const r = await post(form(m, { main: big }), await token(m))
    expect(r.status).toBe(413)
    expect(await usage(m.id)).toMatchObject({ reserved_items: 0 })
  })

  it('reports capacity reasons and leaves no object behind', async () => {
    const m = await member('fn-limit', { items: 1 })
    const jwt = await token(m)
    expect((await post(form(m), jwt)).status).toBe(200)
    const r = await post(form(m), jwt)
    expect(r).toMatchObject({ status: 409, body: { error: 'item_limit' } })
    const { data } = await service.storage.from('wardrobe').list(m.id)
    expect(data).toHaveLength(1) // only the first upload's folder
  })

  it('clients cannot write to the bucket directly', async () => {
    const m = await member('fn-direct', { items: 3 })
    const r = await m.client.storage
      .from('wardrobe')
      .upload(`${m.id}/sneaky/main.webp`, new Blob([MAIN as Uint8Array<ArrayBuffer>], { type: 'image/webp' }))
    expect(r.error).not.toBeNull()
    const rpc = await m.client.rpc(
      'reserve_upload' as never,
      { uid: m.id, op_key: randomUUID(), p_main_bytes: 1, p_thumb_bytes: 1 } as never,
    )
    expect(rpc.error).not.toBeNull() // service-only
  })
})

describe('cleanup-reservations function', () => {
  const cleanup = (key: string | null) =>
    fetch(`${FN}/cleanup-reservations`, {
      method: 'POST',
      headers: key ? { Authorization: `Bearer ${key}` } : {},
    })

  it('requires the service credential', async () => {
    expect((await cleanup(null)).status).toBe(403)
    expect((await cleanup(process.env.VITE_SUPABASE_PUBLISHABLE_KEY!)).status).toBe(403)
  })

  it('deletes staged objects of an abandoned reservation through the Storage API, then frees capacity', async () => {
    await pool.query(
      "update public.reservations set lease_until = now() - interval '1 second' where state = 'cleaning'",
    )
    await cleanup(process.env.SUPABASE_SERVICE_ROLE_KEY!) // drain leftovers so the counts below are ours
    const m = await member('fn-clean', { items: 1 })
    const { rows } = await pool.query('select * from public.reserve_upload($1, $2, $3, $4)', [
      m.id,
      randomUUID(),
      MAIN.length,
      THUMB.length,
    ]) // as postgres: test fixture only
    const r = rows[0] as { main_key: string; thumb_key: string }
    for (const [k, b] of [
      [r.main_key, MAIN],
      [r.thumb_key, THUMB],
    ] as const) {
      const up = await service.storage
        .from('wardrobe')
        .upload(k, new Blob([b as Uint8Array<ArrayBuffer>], { type: 'image/webp' }))
      expect(up.error).toBeNull() // staged, never finalized
    }
    await expire(m.id)
    expect(await usage(m.id)).toMatchObject({ reserved_items: 1 })

    const res = await cleanup(process.env.SUPABASE_SERVICE_ROLE_KEY!)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ claimed: 1, released: 1, failed: 0 })
    expect((await service.storage.from('wardrobe').list(`${m.id}/${r.main_key.split('/')[1]}`)).data).toEqual(
      [],
    )
    expect(await usage(m.id)).toMatchObject({ reserved_items: 0, reserved_bytes: 0 })

    expect((await post(form(m), await token(m))).status).toBe(200) // the retry now fits
  })
})
