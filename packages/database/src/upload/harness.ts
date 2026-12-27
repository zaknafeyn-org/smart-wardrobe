// Shared by the upload integration tests: members, a pg-backed service adapter and a fault-injecting object store.
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { expect } from 'vitest'
import {
  statusFor,
  UploadError,
  type AssetCleanupDb,
  type CleanupDb,
  type FinalizeArgs,
  type ObjectStore,
  type UploadDb,
  type UploadRequest,
} from '../../../../supabase/functions/_shared/upload'
import { activate, createAppClient } from '../index'
import { lossless } from './fixtures'

export const url = process.env.VITE_SUPABASE_URL!
export const anonKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!
export const pool = new pg.Pool({ connectionString: process.env.SUPABASE_DB_URL, max: 12 })

export async function member(tag: string, quota?: { items?: number; bytes?: number }) {
  const email = `${tag}-${randomUUID().slice(0, 8)}@example.test`
  await pool.query('insert into public.allowlist (email_normalized) values ($1)', [email])
  const client = createAppClient(url, anonKey)
  const { data, error } = await client.auth.signUp({ email, password: 'local-test-password-1' })
  expect(error).toBeNull()
  await activate(client)
  const id = data.user!.id
  if (quota)
    await pool.query(
      'update public.user_quotas set max_items = coalesce($2, max_items), max_bytes = coalesce($3, max_bytes) where user_id = $1',
      [id, quota.items ?? null, quota.bytes ?? null],
    )
  const { rows } = await pool.query(
    "select c.id cat, s.id sub from public.categories c join public.subcategories s on s.parent_id = c.id and s.owner = c.owner and s.seed_key = 'shirts' where c.owner = $1 and c.seed_key = 'tops'",
    [id],
  )
  return { client, id, email, category: rows[0].cat as string, subcategory: rows[0].sub as string }
}

const asError = (e: unknown) => {
  const x = e as { code?: string; message?: string }
  if (x.code === '23503') return new UploadError('invalid_category', 422)
  const m = String(x.message ?? '').trim()
  return new UploadError(m, statusFor(m))
}
export async function asService<T>(f: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect()
  try {
    await c.query('begin')
    await c.query('set local role service_role')
    const out = await f(c)
    await c.query('commit')
    return out
  } catch (e) {
    await c.query('rollback')
    throw asError(e)
  } finally {
    c.release()
  }
}

export const reserveSql = 'select * from public.reserve_upload($1, $2, $3, $4)'
export const pgDb: UploadDb & CleanupDb = {
  reserve: (uid, op, mb, tb) =>
    asService(async (c) => (await c.query(reserveSql, [uid, op, mb, tb])).rows[0]),
  finalize: (a: FinalizeArgs) =>
    asService(
      async (c) =>
        (
          await c.query(
            'select public.finalize_upload($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) as r',
            [
              a.uid,
              a.opKey,
              a.mainBytes,
              a.thumbBytes,
              a.width,
              a.height,
              a.thumbWidth,
              a.thumbHeight,
              a.hasAlpha,
              a.sourceHash,
              a.encodedHash,
              a.category,
              a.subcategory,
              a.name,
            ],
          )
        ).rows[0].r,
    ),
  reserveReplacement: (uid, op, item, mb, tb) =>
    asService(
      async (c) =>
        (
          await c.query('select * from public.reserve_replacement($1, $2, $3, $4, $5)', [
            uid,
            op,
            item,
            mb,
            tb,
          ])
        ).rows[0],
    ),
  finalizeReplacement: (a) =>
    asService(
      async (c) =>
        (
          await c.query('select public.finalize_replacement($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as r', [
            a.uid,
            a.opKey,
            a.mainBytes,
            a.thumbBytes,
            a.width,
            a.height,
            a.thumbWidth,
            a.thumbHeight,
            a.hasAlpha,
            a.sourceHash,
            a.encodedHash,
          ])
        ).rows[0].r,
    ),
  reservePreview: (uid, op, outfit, revision, renderer, mb, tb) =>
    asService(
      async (c) =>
        (
          await c.query('select * from public.reserve_preview($1, $2, $3, $4, $5, $6, $7)', [
            uid,
            op,
            outfit,
            revision,
            renderer,
            mb,
            tb,
          ])
        ).rows[0],
    ),
  finalizePreview: (a) =>
    asService(
      async (c) =>
        (
          await c.query('select public.finalize_preview($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as r', [
            a.uid,
            a.opKey,
            a.mainBytes,
            a.thumbBytes,
            a.width,
            a.height,
            a.thumbWidth,
            a.thumbHeight,
            a.hasAlpha,
            a.encodedHash,
          ])
        ).rows[0].r,
    ),
  claim: (limit) =>
    asService(
      async (c) => (await c.query('select * from public.claim_expired_reservations($1)', [limit])).rows,
    ),
  release: (id) =>
    asService(async (c) => void (await c.query('select public.release_reservation($1)', [id]))),
}

export const pgAssets: AssetCleanupDb = {
  claim: (limit) =>
    asService(async (c) => (await c.query('select * from public.claim_pending_assets($1)', [limit])).rows),
  release: (id) => asService(async (c) => void (await c.query('select public.release_asset($1)', [id]))),
}

/** In-memory bucket whose operations can be made to fail, to simulate crashes between steps. */
export class FaultyStore implements ObjectStore {
  objects = new Map<string, number>()
  puts: string[] = []
  failPut: ((key: string) => boolean) | null = null
  failRemove = false
  lieOnRemove = false
  async size(k: string) {
    return this.objects.get(k) ?? null
  }
  async put(k: string, b: Uint8Array) {
    if (this.failPut?.(k)) throw new UploadError('storage_error', 502)
    this.puts.push(k)
    this.objects.set(k, b.length)
  }
  async remove(keys: string[]) {
    if (this.failRemove) throw new UploadError('storage_error', 502)
    if (!this.lieOnRemove) keys.forEach((k) => this.objects.delete(k))
  }
}

export const sha256Hex = async (b: Uint8Array) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')

export const MAIN = lossless({ w: 800, h: 600, alpha: true, bytes: 4000 })
export const THUMB = lossless({ w: 256, h: 192, alpha: true, bytes: 900 })
export const BYTES = MAIN.length + THUMB.length

export const request = (
  m: Awaited<ReturnType<typeof member>>,
  op: string = randomUUID(),
  o: Partial<UploadRequest> = {},
): UploadRequest => ({
  uid: m.id,
  opKey: op,
  main: MAIN,
  thumb: THUMB,
  sourceHash: 'd'.repeat(64),
  category: m.category,
  subcategory: m.subcategory,
  name: 'Test shirt',
  ...o,
})

export const usage = async (id: string) =>
  (
    await pool.query(
      'select item_count, stored_bytes::int, reserved_items, reserved_bytes::int from public.usage where user_id = $1',
      [id],
    )
  ).rows[0] as {
    item_count: number
    stored_bytes: number
    reserved_items: number
    reserved_bytes: number
  }
export const globalCap = async () =>
  (
    await pool.query(
      'select stored_items, stored_bytes::bigint, reserved_items, reserved_bytes::bigint from public.global_capacity',
    )
  ).rows[0]
export const itemCount = async (id: string) =>
  Number(
    (await pool.query('select count(*) from public.clothing_items where owner = $1', [id])).rows[0].count,
  )
export const stateOf = async (id: string, op: string) =>
  (
    await pool.query('select state from public.reservations where owner = $1 and operation_key = $2', [
      id,
      op,
    ])
  ).rows[0]?.state as string | undefined
export const expire = (id: string) =>
  pool.query(
    "update public.reservations set expires_at = now() - interval '1 minute' where owner = $1 and state = 'reserved'",
    [id],
  )
export const endLease = (id: string) =>
  pool.query(
    "update public.reservations set lease_until = now() - interval '1 second' where owner = $1 and state = 'cleaning'",
    [id],
  )
