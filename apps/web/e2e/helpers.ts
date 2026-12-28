import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import pg from 'pg'
import zlib from 'node:zlib'
import { expect, type Page } from '@playwright/test'

export const PASSWORD = 'local-test-password-1'

/** Synthetic identity: allowlist row + Auth user, created against the LOCAL stack only. */
export async function newMember(tag: string, opts: { keepAllowlist?: boolean } = {}) {
  const email = `${tag}-${randomUUID().slice(0, 8)}@example.test`
  const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL })
  await db.connect()
  try {
    await db.query('insert into public.allowlist (email_normalized) values ($1)', [email])
    const { error } = await createClient(
      process.env.VITE_SUPABASE_URL!,
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY!,
    ).auth.signUp({ email, password: PASSWORD })
    if (error) throw error
    if (opts.keepAllowlist === false)
      await db.query('delete from public.allowlist where email_normalized = $1', [email])
  } finally {
    await db.end()
  }
  return { email, password: PASSWORD }
}

export async function signIn(page: Page, who: { email: string; password: string }) {
  await page.goto('/')
  await page.getByLabel(/test email/i).fill(who.email)
  await page.getByLabel(/test password/i).fill(who.password)
  await page.getByRole('button', { name: /test sign in/i }).click()
}

/** Built app only: waits until the service worker is installed and controls the page. */
export async function controlled(page: Page) {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload() // a first visit is not controlled until it reloads
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
}

/** Direct DB access for fixtures the app cannot create yet (garments arrive in phase 5/6). Local stack only. */
export async function withDb<T>(f: (db: pg.Client) => Promise<T>): Promise<T> {
  const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL })
  await db.connect()
  try {
    return await f(db)
  } finally {
    await db.end()
  }
}
export const userId = (email: string) =>
  withDb(
    async (db) =>
      (await db.query('select id from auth.users where email = $1', [email])).rows[0].id as string,
  )

/**
 * Waits until the draft with this title is stored. After an edit to an already saved outfit the save status can still read
 * "clean" for a moment, so the status alone does not prove that the edit was saved.
 */
export const draftStored = (owner: string, title: string) =>
  expect
    .poll(
      () =>
        withDb(async (db) =>
          (
            await db.query(
              "select v.title from public.outfits o join public.outfit_versions v on v.outfit = o.id and v.kind = 'draft' where o.owner = $1",
              [owner],
            )
          ).rows.map((r) => r.title as string | null),
        ),
      { timeout: 20_000 },
    )
    .toContain(title)

/** Minimal RGBA PNG writer so fixtures are generated at test time (no photographs are committed). */
export function makePng(
  w: number,
  h: number,
  pixel: (x: number, y: number) => [number, number, number, number],
): Buffer {
  const crcTable = (b: Buffer) => zlib.crc32(b)
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crcTable(body) >>> 0)
    return Buffer.concat([len, body, crc])
  }
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(pixel(x, y), y * (w * 4 + 1) + 1 + x * 4)
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Encodes a JPEG in the page (canvas) and splices in an EXIF APP1 segment with the given orientation. */
export async function makeJpeg(page: Page, w: number, h: number, orientation = 1): Promise<Buffer> {
  const b64 = await page.evaluate(
    async ([w, h]) => {
      const c = document.createElement('canvas')
      c.width = w!
      c.height = h!
      const x = c.getContext('2d')!
      x.fillStyle = '#c0392b' // left half red, right half blue: orientation is observable
      x.fillRect(0, 0, w! / 2, h!)
      x.fillStyle = '#2471a3'
      x.fillRect(w! / 2, 0, w! / 2, h!)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9))
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let s = ''
      for (const v of bytes) s += String.fromCharCode(v)
      return btoa(s)
    },
    [w, h],
  )
  const jpeg = Buffer.from(b64, 'base64')
  const tiff = Buffer.from([
    0x4d,
    0x4d,
    0,
    0x2a,
    0,
    0,
    0,
    8,
    0,
    1,
    0x01,
    0x12,
    0,
    3,
    0,
    0,
    0,
    1,
    0,
    orientation,
    0,
    0,
    0,
    0,
    0,
    0,
  ])
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), tiff])
  const len = Buffer.alloc(2)
  len.writeUInt16BE(exif.length + 2)
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1]), len, exif, jpeg.subarray(2)])
}

/** A valid 1x1 lossless WebP, so seeded cards decode in the browser. */
const TINY_WEBP = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64')

export interface SeedOptions {
  /** Explicit created_at step in seconds; every 5th item repeats the previous time so sort ties are real. */
  tieEvery?: number
  name?: (n: number) => string | null
}
/**
 * Garments for the acceptance tests without going through upload-image (its rate limit would dominate).
 * One shared image asset (two bytes-for-real objects in the private bucket, uploaded by the service role),
 * item rows by SQL, and quota counters kept consistent. LOCAL stack only.
 */
export async function seedItems(email: string, count: number, opts: SeedOptions = {}) {
  const owner = await userId(email)
  const svc = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const assetId = randomUUID()
  const mainKey = `${owner}/${assetId}/main.webp`
  const thumbKey = `${owner}/${assetId}/thumb.webp`
  for (const key of [mainKey, thumbKey]) {
    const { error } = await svc.storage.from('wardrobe').upload(key, TINY_WEBP, { contentType: 'image/webp' })
    if (error) throw error
  }
  const tie = opts.tieEvery ?? 5
  await withDb(async (db) => {
    await db.query(
      `insert into public.image_assets (id, owner, main_key, thumb_key, width, height, thumb_width, thumb_height, main_bytes, thumb_bytes, has_alpha, source_hash, encoded_hash)
       values ($1, $2, $3, $4, 1, 1, 1, 1, $5, $5, false, repeat('a', 64), repeat('b', 64))`,
      [assetId, owner, mainKey, thumbKey, TINY_WEBP.length],
    )
    const cats = (
      await db.query('select id from public.categories where owner = $1 order by rank limit 2', [owner])
    ).rows
    const names = Array.from({ length: count }, (_, i) =>
      opts.name ? opts.name(i + 1) : `Item ${String(i + 1).padStart(3, '0')}`,
    )
    await db.query(
      `insert into public.clothing_items (owner, category_id, name, image_id, created_at, seasons, favorite)
       select $1, ($2::uuid[])[1 + g % 2], (($3::text[])[g]), $4,
         timestamptz '2026-03-01 00:00:00.123456+00' + (g - (g % $5 = 0)::int || ' minutes')::interval,
         case g % 4 when 0 then '{spring}'::text[] when 1 then '{summer}' when 2 then '{autumn,winter}' else '{}' end,
         g % 10 = 0
       from generate_series(1, $6) g`,
      [owner, cats.map((c) => c.id), names, assetId, tie, count],
    )
    await db.query(
      'update public.usage set item_count = item_count + $2, stored_bytes = stored_bytes + $3 where user_id = $1',
      [owner, count, TINY_WEBP.length * 2],
    )
  })
  return { owner }
}

/** Signs in (which activates the membership), seeds garments, applies the batch size and reloads so the app sees them. */
export async function openWithItems(
  page: Page,
  who: { email: string; password: string },
  count: number,
  opts: SeedOptions & { batch?: number; beforeReload?: (owner: string) => Promise<void> } = {},
) {
  await signIn(page, who)
  await page.getByRole('navigation').waitFor()
  const seeded = await seedItems(who.email, count, opts)
  if (opts.batch)
    await withDb(
      async (db) =>
        void (await db.query('update public.user_settings set batch_size = $2 where user_id = $1', [
          seeded.owner,
          opts.batch,
        ])),
    )
  await opts.beforeReload?.(seeded.owner)
  await page.reload()
  return seeded
}
