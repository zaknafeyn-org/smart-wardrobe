import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import pg from 'pg'
import zlib from 'node:zlib'
import type { Page } from '@playwright/test'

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
