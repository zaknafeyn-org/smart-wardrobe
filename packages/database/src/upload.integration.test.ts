import { randomUUID } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  cleanupExpired,
  uploadImage,
  UploadError,
  type UploadDb,
} from '../../../supabase/functions/_shared/upload'
import {
  BYTES,
  endLease,
  expire,
  FaultyStore,
  globalCap,
  itemCount,
  MAIN,
  member,
  pgDb,
  pool,
  request,
  reserveSql,
  sha256Hex,
  stateOf,
  THUMB,
  usage,
} from './upload/harness'

afterAll(() => pool.end())

const run =
  (store: FaultyStore, db: UploadDb = pgDb) =>
  (m: Awaited<ReturnType<typeof member>>, op: string, o = {}) =>
    uploadImage({ db, store, sha256Hex }, request(m, op, o))
const reason = async (p: Promise<unknown>) =>
  await p.then(
    () => 'ok',
    (e: unknown) => (e instanceof UploadError ? e.code : `other:${String(e)}`),
  )
const flaky = (fn: 'finalize' | 'reserve'): UploadDb => {
  let failed = false
  return {
    ...pgDb,
    [fn]: async (...a: never[]) => {
      if (!failed) {
        failed = true
        throw new UploadError('network', 502)
      }
      return (pgDb[fn] as (...x: never[]) => unknown)(...a)
    },
  } as UploadDb
}

describe('crash matrix: a retry with the same operation key always converges and never double charges', () => {
  it('crash right after reserve (no object written)', async () => {
    const m = await member('crash1', { items: 5 })
    const store = new FaultyStore()
    const op = randomUUID()
    store.failPut = () => true
    expect(await reason(run(store)(m, op))).toBe('storage_error')
    expect(await usage(m.id)).toMatchObject({
      reserved_items: 1,
      reserved_bytes: BYTES,
      item_count: 0,
      stored_bytes: 0,
    })
    expect(store.objects.size).toBe(0)
    store.failPut = null
    const out = await run(store)(m, op)
    expect(out.replayed).toBe(false)
    expect(await usage(m.id)).toEqual({
      item_count: 1,
      stored_bytes: BYTES,
      reserved_items: 0,
      reserved_bytes: 0,
    })
    expect(await itemCount(m.id)).toBe(1)
  })

  it('partial object write: the main image is stored, the thumbnail write crashes', async () => {
    const m = await member('crash2', { items: 5 })
    const store = new FaultyStore()
    const op = randomUUID()
    store.failPut = (k) => k.endsWith('thumb.webp')
    expect(await reason(run(store)(m, op))).toBe('storage_error')
    expect([...store.objects.keys()].map((k) => k.split('/').pop())).toEqual(['main.webp'])
    expect(await stateOf(m.id, op)).toBe('reserved')
    store.failPut = null
    await run(store)(m, op)
    expect(store.puts.filter((k) => k.endsWith('main.webp'))).toHaveLength(1) // not written twice
    expect(await usage(m.id)).toEqual({
      item_count: 1,
      stored_bytes: BYTES,
      reserved_items: 0,
      reserved_bytes: 0,
    })
  })

  it('both objects written, then the finalize call is lost', async () => {
    const m = await member('crash3', { items: 5 })
    const store = new FaultyStore()
    const op = randomUUID()
    expect(await reason(run(store, flaky('finalize'))(m, op))).toBe('network')
    expect(store.objects.size).toBe(2)
    expect(await usage(m.id)).toMatchObject({ reserved_items: 1, item_count: 0 })
    await run(store)(m, op)
    expect(await itemCount(m.id)).toBe(1)
    expect(store.puts).toHaveLength(2)
  })

  it('finalize is atomic: a rejected commit changes no counter and creates no item', async () => {
    const a = await member('crash4a', { items: 5 })
    const b = await member('crash4b')
    const store = new FaultyStore()
    const op = randomUUID()
    expect(await reason(run(store)(a, op, { category: b.category, subcategory: null }))).toBe(
      'invalid_category',
    )
    expect(await usage(a.id)).toEqual({
      item_count: 0,
      stored_bytes: 0,
      reserved_items: 1,
      reserved_bytes: BYTES,
    })
    expect(await itemCount(a.id)).toBe(0)
    expect(
      (await pool.query('select count(*)::int n from public.image_assets where owner = $1', [a.id])).rows[0]
        .n,
    ).toBe(0)
    await run(store)(a, op) // correct category, same operation
    expect(await usage(a.id)).toEqual({
      item_count: 1,
      stored_bytes: BYTES,
      reserved_items: 0,
      reserved_bytes: 0,
    })
  })

  it('a replay after commit returns the same item and charges nothing', async () => {
    const m = await member('crash5', { items: 5 })
    const store = new FaultyStore()
    const op = randomUUID()
    const first = await run(store)(m, op)
    const again = await run(store)(m, op)
    expect(again).toMatchObject({ item_id: first.item_id, replayed: true })
    expect(await usage(m.id)).toEqual({
      item_count: 1,
      stored_bytes: BYTES,
      reserved_items: 0,
      reserved_bytes: 0,
    })
    expect(store.puts).toHaveLength(2)
  })

  it('a lost reserve response is recovered by replay', async () => {
    const m = await member('crash6', { items: 5 })
    const op = randomUUID()
    const store = new FaultyStore()
    await pgDb.reserve(m.id, op, request(m).main.length, request(m).thumb.length) // reserved server-side, response never arrived
    await run(store)(m, op)
    expect(await usage(m.id)).toEqual({
      item_count: 1,
      stored_bytes: BYTES,
      reserved_items: 0,
      reserved_bytes: 0,
    })
  })
})

describe('abandoned uploads: capacity returns only after deletion is confirmed', () => {
  // Cleanup is global; start each test with no other pending reservation so counts are about this test only.
  beforeEach(async () => {
    await pool.query(
      "update public.reservations set lease_until = now() - interval '1 second' where state = 'cleaning'",
    )
    await cleanupExpired({ db: pgDb, store: new FaultyStore() }, 100)
  })
  it('an upload stops after both writes; the slot is blocked, then cleanup frees it and a retry succeeds', async () => {
    const m = await member('abandon', { items: 1 })
    const store = new FaultyStore()
    const g0 = await globalCap()
    expect(await reason(run(store, flaky('finalize'))(m, randomUUID()))).toBe('network') // winner never finishes
    expect(await reason(run(store)(m, randomUUID()))).toBe('item_limit') // slot is held
    expect(store.puts).toHaveLength(2) // the loser wrote nothing

    await expire(m.id)
    expect(await usage(m.id)).toMatchObject({ reserved_items: 1, reserved_bytes: BYTES }) // still charged: expiry alone frees nothing
    const out = await cleanupExpired({ db: pgDb, store })
    expect(out).toMatchObject({ claimed: 1, released: 1, failed: 0 })
    expect(store.objects.size).toBe(0)
    expect(await usage(m.id)).toEqual({
      item_count: 0,
      stored_bytes: 0,
      reserved_items: 0,
      reserved_bytes: 0,
    })
    expect((await globalCap()).reserved_bytes).toBe(g0.reserved_bytes)

    await run(store)(m, randomUUID()) // unused capacity was returned
    expect(await itemCount(m.id)).toBe(1)
  })

  it('an expired reservation can no longer be committed, even before cleanup runs', async () => {
    const m = await member('late', { items: 3 })
    const store = new FaultyStore()
    const op = randomUUID()
    await reason(run(store, flaky('finalize'))(m, op))
    await expire(m.id)
    expect(await reason(run(store)(m, op))).toBe('reservation_expired')
    expect(await itemCount(m.id)).toBe(0)
  })

  it('cleanup that crashes while deleting keeps capacity charged and is retried after the lease', async () => {
    const m = await member('cleanfail', { items: 3 })
    const store = new FaultyStore()
    await reason(run(store, flaky('finalize'))(m, randomUUID()))
    await expire(m.id)
    store.failRemove = true
    expect(await cleanupExpired({ db: pgDb, store })).toMatchObject({ failed: 1, released: 0 })
    expect(await usage(m.id)).toMatchObject({ reserved_items: 1, reserved_bytes: BYTES })
    expect(
      (await pool.query('select state from public.reservations where owner = $1', [m.id])).rows[0].state,
    ).toBe('cleaning')
    expect(await cleanupExpired({ db: pgDb, store })).toMatchObject({ claimed: 0 }) // leased: nobody else touches it
    store.failRemove = false
    await endLease(m.id)
    expect(await cleanupExpired({ db: pgDb, store })).toMatchObject({ claimed: 1, released: 1 })
    expect(await usage(m.id)).toMatchObject({ reserved_items: 0, reserved_bytes: 0 })
  })

  it('a removal that reports success but leaves the object does not release capacity', async () => {
    const m = await member('lying', { items: 3 })
    const store = new FaultyStore()
    await reason(run(store, flaky('finalize'))(m, randomUUID()))
    await expire(m.id)
    store.lieOnRemove = true
    expect(await cleanupExpired({ db: pgDb, store })).toMatchObject({ failed: 1, released: 0 })
    expect(await usage(m.id)).toMatchObject({ reserved_bytes: BYTES })
  })
})

describe('acceptance: two uploads race for one slot', () => {
  it('with the reservation lock held, the second upload waits, then fails before any storage write', async () => {
    const m = await member('race1', { items: 1 })
    const store = new FaultyStore()
    const opA = randomUUID()
    const holder = await pool.connect()
    await holder.query('begin')
    await holder.query('set local role service_role')
    await holder.query(reserveSql, [m.id, opA, MAIN.length, THUMB.length]) // winner holds the slot inside an open transaction

    let settled = false
    const loser = reason(run(store)(m, randomUUID())).finally(() => (settled = true))
    await new Promise((r) => setTimeout(r, 600))
    expect(settled).toBe(false) // genuinely blocked behind the held lock, not passing by luck

    await holder.query('commit')
    holder.release()
    expect(await loser).toBe('item_limit')
    expect(store.puts).toEqual([]) // refused before any storage write

    await run(store)(m, opA) // winner completes
    expect(await itemCount(m.id)).toBe(1)
    expect(await usage(m.id)).toEqual({
      item_count: 1,
      stored_bytes: BYTES,
      reserved_items: 0,
      reserved_bytes: 0,
    })
  })

  it('simultaneous requests commit exactly one garment', async () => {
    const m = await member('race2', { items: 1 })
    const store = new FaultyStore()
    const results = await Promise.all([
      reason(run(store)(m, randomUUID())),
      reason(run(store)(m, randomUUID())),
    ])
    expect(results.sort()).toEqual(['item_limit', 'ok'])
    expect(await itemCount(m.id)).toBe(1)
    expect(store.puts).toHaveLength(2) // only the winner's two objects
  })

  it('byte limit races too: two uploads that each fit alone cannot both commit', async () => {
    const m = await member('race3', { items: 5, bytes: Math.floor(BYTES * 1.5) })
    const store = new FaultyStore()
    const results = await Promise.all([
      reason(run(store)(m, randomUUID())),
      reason(run(store)(m, randomUUID())),
    ])
    expect(results.sort()).toEqual(['byte_limit', 'ok'])
    expect((await usage(m.id)).stored_bytes).toBe(BYTES)
  })
})

describe('limits', () => {
  it('a lowered quota keeps content and blocks growth', async () => {
    const m = await member('reduced', { items: 3 })
    const store = new FaultyStore()
    await run(store)(m, randomUUID())
    await pool.query('update public.user_quotas set max_items = 0, max_bytes = 1 where user_id = $1', [m.id])
    expect(await reason(run(store)(m, randomUUID()))).toBe('item_limit')
    expect(await itemCount(m.id)).toBe(1)
  })

  it('the global ceiling refuses before any storage write', async () => {
    const m = await member('global', { items: 5 })
    const store = new FaultyStore()
    const before = await globalCap()
    await pool.query('update public.global_capacity set max_bytes = stored_bytes + reserved_bytes + 10')
    try {
      expect(await reason(run(store)(m, randomUUID()))).toBe('global_limit')
      expect(store.puts).toEqual([])
    } finally {
      await pool.query('update public.global_capacity set max_bytes = 838860800')
    }
    expect((await globalCap()).reserved_bytes).toBe(before.reserved_bytes)
  })

  it('rate limits runaway clients per account', async () => {
    const m = await member('rate', { items: 100, bytes: 100_000_000 })
    for (let i = 0; i < 30; i++) await pgDb.reserve(m.id, randomUUID(), 1000, 100)
    expect(await reason(pgDb.reserve(m.id, randomUUID(), 1000, 100))).toBe('rate_limited')
    await pool.query(
      "update public.reservations set expires_at = now() - interval '1 minute' where owner = $1",
      [m.id],
    ) // keep the shared global counters tidy
    const store = new FaultyStore()
    for (let i = 0; i < 2; i++) await cleanupExpired({ db: pgDb, store }, 100)
  })
})
