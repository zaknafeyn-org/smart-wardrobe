import { randomUUID } from 'node:crypto'
import { afterAll, expect, it } from 'vitest'
import { lossless } from './upload/fixtures'
import { member, pool } from './upload/harness'

afterAll(() => pool.end())

// ADR 0004: measure function budgets early. Hosted free-plan limits are CPU ~2 s and 256 MB; this checks the worst allowed
// payload end to end on the local runtime and prints the wall time. A wall-time ceiling guards against accidental regressions.
it('a maximum-size upload completes quickly', async () => {
  const m = await member('budget', { items: 3, bytes: 10_000_000 })
  const main = lossless({ w: 1536, h: 1024, alpha: true, bytes: 512_000 })
  const thumb = lossless({ w: 384, h: 256, alpha: true, bytes: 102_400 })
  const f = new FormData()
  f.set('main', new Blob([main as Uint8Array<ArrayBuffer>], { type: 'image/webp' }))
  f.set('thumb', new Blob([thumb as Uint8Array<ArrayBuffer>], { type: 'image/webp' }))
  f.set('operation_key', randomUUID())
  f.set('source_hash', 'a'.repeat(64))
  f.set('category_id', m.category)
  const jwt = (await m.client.auth.getSession()).data.session!.access_token
  const t0 = performance.now()
  const r = await fetch(`${process.env.VITE_SUPABASE_URL}/functions/v1/upload-image`, {
    method: 'POST',
    body: f,
    headers: { Authorization: `Bearer ${jwt}` },
  })
  const ms = Math.round(performance.now() - t0)
  console.log(`upload-image max payload (${main.length + thumb.length} bytes): HTTP ${r.status} in ${ms} ms`)
  expect(r.status).toBe(200)
  expect(ms).toBeLessThan(5000)
})
