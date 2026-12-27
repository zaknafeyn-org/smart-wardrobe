import { describe, expect, it } from 'vitest'
import {
  cleanupExpired,
  statusFor,
  uploadImage,
  UploadError,
  type FinalizeArgs,
  type ObjectStore,
  type Reservation,
  type UploadDb,
} from '../../../../supabase/functions/_shared/upload'
import { lossless, lossy, PNG } from './fixtures'

const UID = '11111111-1111-4111-8111-111111111111'
const OP = '22222222-2222-4222-8222-222222222222'
const CAT = '33333333-3333-4333-8333-333333333333'
const HASH = 'c'.repeat(64)
const FUTURE = () => new Date(Date.now() + 600_000).toISOString()

function rig(over: Partial<Reservation> = {}) {
  const calls: string[] = []
  const objects = new Map<string, number>()
  const res: Reservation = {
    id: 'r',
    state: 'reserved',
    main_key: `${UID}/r/main.webp`,
    thumb_key: `${UID}/r/thumb.webp`,
    main_bytes: 0,
    thumb_bytes: 0,
    expires_at: FUTURE(),
    ...over,
  }
  const db: UploadDb = {
    async reserve(_u, _o, mb, tb) {
      calls.push('reserve')
      return { ...res, main_bytes: mb, thumb_bytes: tb }
    },
    async finalize(a: FinalizeArgs) {
      calls.push(`finalize:${a.mainBytes}:${a.encodedHash.length}`)
      return { item_id: 'item', asset_id: 'r', replayed: res.state === 'committed' }
    },
    async reserveReplacement(_u, _o, item, mb, tb) {
      calls.push(`reserveReplacement:${item}`)
      return { ...res, main_bytes: mb, thumb_bytes: tb }
    },
    async finalizeReplacement(a) {
      calls.push(`finalizeReplacement:${a.mainBytes}`)
      return { item_id: 'item', asset_id: 'r', replayed: res.state === 'committed' }
    },
    async reservePreview(_u, _o, outfit, revision, renderer, mb, tb, target) {
      calls.push(
        `reservePreview:${outfit}:${revision}:${renderer}${target === 'published' ? ':published' : ''}`,
      )
      return { ...res, main_bytes: mb, thumb_bytes: tb }
    },
    async finalizePreview(a) {
      calls.push(`finalizePreview:${a.mainBytes}`)
      return { asset_id: 'r', replayed: res.state === 'committed' }
    },
  }
  const store: ObjectStore = {
    async size(k) {
      return objects.get(k) ?? null
    },
    async put(k, b) {
      calls.push(`put:${k.split('/').pop()}`)
      objects.set(k, b.length)
    },
    async remove(keys) {
      keys.forEach((k) => objects.delete(k))
    },
  }
  return { calls, objects, db, store, deps: { db, store, sha256Hex: async () => 'f'.repeat(64) } }
}
const req = (o: Partial<Parameters<typeof uploadImage>[1]> = {}) => ({
  uid: UID,
  opKey: OP,
  main: lossless({ w: 800, h: 600, alpha: true, bytes: 4000 }),
  thumb: lossless({ w: 256, h: 192, alpha: true, bytes: 900 }),
  sourceHash: HASH,
  category: CAT,
  subcategory: null,
  name: 'Shirt',
  ...o,
})
const fails = async (p: Promise<unknown>) =>
  await p.then(
    () => 'ok',
    (e: unknown) => (e instanceof UploadError ? e.code : `other:${String(e)}`),
  )

const ITEM = '11111111-1111-4111-8111-111111111111'
describe('replacement order', () => {
  it('uses the replacement reserve and finalize, ignores category fields, and stages the same way', async () => {
    const r = rig()
    const out = await uploadImage(
      r.deps,
      req({ replaceItemId: ITEM, category: 'ignored', subcategory: 'ignored' }),
    )
    expect(out).toMatchObject({ item_id: 'item' })
    expect(r.calls).toEqual([
      `reserveReplacement:${ITEM}`,
      'put:main.webp',
      'put:thumb.webp',
      'finalizeReplacement:4000',
    ])
  })
  it('refuses a malformed item id before reserving anything', async () => {
    const r = rig()
    expect(await fails(uploadImage(r.deps, req({ replaceItemId: 'nope' })))).toBe('invalid_request')
    expect(r.calls).toEqual([])
  })
  it('a payload that differs from the reservation stages nothing', async () => {
    const r = rig()
    r.db.reserveReplacement = async () => ({
      id: 'r',
      state: 'reserved',
      main_key: 'k/m',
      thumb_key: 'k/t',
      main_bytes: 1,
      thumb_bytes: 1,
      expires_at: FUTURE(),
    })
    expect(await fails(uploadImage(r.deps, req({ replaceItemId: ITEM })))).toBe('operation_conflict')
    expect(r.objects.size).toBe(0)
  })
  it('maps the new database reasons to statuses', async () => {
    const { statusFor } = await import('../../../../supabase/functions/_shared/upload')
    expect([
      statusFor('conflict'),
      statusFor('not_found'),
      statusFor('operation_conflict'),
      statusFor('nonsense'),
    ]).toEqual([409, 404, 409, 500])
  })
})

describe('uploadImage preview of an outfit draft', () => {
  const OUTFIT = '10000000-0000-0000-0000-000000000001'
  const pv = (o: Partial<Parameters<typeof uploadImage>[1]> = {}) =>
    req({
      preview: { outfitId: OUTFIT, revision: 3, renderer: 1 },
      sourceHash: '',
      category: '',
      name: null,
      main: lossless({ w: 600, h: 750, alpha: true, bytes: 4000 }),
      ...o,
    })
  it('reserves bound to the revision, stages both objects and finalizes as a preview, never as an item', async () => {
    const r = rig()
    const out = await uploadImage(r.deps, pv())
    expect(out).toMatchObject({ asset_id: 'r', replayed: false })
    expect(out).not.toHaveProperty('item_id')
    expect(r.calls).toEqual([
      `reservePreview:${OUTFIT}:3:1`,
      'put:main.webp',
      'put:thumb.webp',
      'finalizePreview:4000',
    ])
  })
  it('can target the publication: the target reaches the reservation, an unknown one is refused', async () => {
    const r = rig()
    await uploadImage(
      r.deps,
      pv({ preview: { outfitId: OUTFIT, revision: 3, renderer: 1, target: 'published' } }),
    )
    expect(r.calls[0]).toBe(`reservePreview:${OUTFIT}:3:1:published`)
    const bad = rig()
    expect(
      await fails(
        uploadImage(
          bad.deps,
          pv({ preview: { outfitId: OUTFIT, revision: 3, renderer: 1, target: 'x' as 'draft' } }),
        ),
      ),
    ).toBe('invalid_request')
    expect(bad.calls).toEqual([])
  })
  it('needs no source hash but a valid outfit and revision', async () => {
    const r = rig()
    expect(
      await fails(uploadImage(r.deps, pv({ preview: { outfitId: 'nope', revision: 3, renderer: 1 } }))),
    ).toBe('invalid_request')
    expect(
      await fails(uploadImage(r.deps, pv({ preview: { outfitId: OUTFIT, revision: 0, renderer: 1 } }))),
    ).toBe('invalid_request')
    expect(
      await fails(uploadImage(r.deps, pv({ preview: { outfitId: OUTFIT, revision: 1.5, renderer: 1 } }))),
    ).toBe('invalid_request')
    expect(
      await fails(uploadImage(r.deps, pv({ preview: { outfitId: OUTFIT, revision: 3, renderer: 0 } }))),
    ).toBe('invalid_request')
    expect(r.calls).toEqual([])
  })
  it('refuses a picture larger than a preview before reserving', async () => {
    const r = rig()
    const big = lossless({ w: 800, h: 1000, alpha: true, bytes: 4000 })
    expect(await fails(uploadImage(r.deps, pv({ main: big })))).toBe('invalid_image')
    expect(r.calls).toEqual([])
  })
  it('a payload that differs from the reservation stages nothing', async () => {
    const r = rig()
    r.db.reservePreview = async () => ({
      id: 'r',
      state: 'reserved',
      main_key: 'k/m',
      thumb_key: 'k/t',
      main_bytes: 1,
      thumb_bytes: 1,
      expires_at: FUTURE(),
    })
    expect(await fails(uploadImage(r.deps, pv()))).toBe('operation_conflict')
    expect(r.objects.size).toBe(0)
  })
})

describe('uploadImage order', () => {
  it('validates, reserves, writes main then thumbnail, then finalizes with verified sizes', async () => {
    const r = rig()
    const out = await uploadImage(r.deps, req())
    expect(out).toMatchObject({ item_id: 'item', replayed: false })
    expect(r.calls).toEqual(['reserve', 'put:main.webp', 'put:thumb.webp', 'finalize:4000:64'])
  })
  it('refuses bad input before reserving anything', async () => {
    const cases: [string, Partial<Parameters<typeof uploadImage>[1]>, string][] = [
      ['png as main', { main: PNG }, 'invalid_image'],
      ['truncated thumbnail', { thumb: lossless({ w: 10, h: 10 }).slice(0, 30) }, 'invalid_image'],
      ['main too large in pixels', { main: lossless({ w: 1537, h: 10 }) }, 'invalid_image'],
      ['thumbnail too large in pixels', { thumb: lossy({ w: 385, h: 10 }) }, 'invalid_image'],
      ['main too heavy', { main: lossless({ w: 10, h: 10, bytes: 512_001 }) }, 'invalid_image'],
      ['thumbnail too heavy', { thumb: lossless({ w: 10, h: 10, bytes: 102_401 }) }, 'invalid_image'],
      ['bad operation key', { opKey: 'nope' }, 'invalid_request'],
      ['bad source hash', { sourceHash: 'XYZ' }, 'invalid_request'],
      ['bad category', { category: 'x' }, 'invalid_request'],
      ['bad subcategory', { subcategory: 'x' }, 'invalid_request'],
    ]
    for (const [label, o, want] of cases) {
      const r = rig()
      expect(await fails(uploadImage(r.deps, req(o)))).toBe(want)
      expect(r.calls, label).toEqual([])
    }
  })
  it('a refused reservation writes no object', async () => {
    const r = rig()
    r.db.reserve = async () => {
      r.calls.push('reserve')
      throw new UploadError('item_limit', 409)
    }
    expect(await fails(uploadImage(r.deps, req()))).toBe('item_limit')
    expect(r.calls).toEqual(['reserve'])
    expect(r.objects.size).toBe(0)
  })
  it('a retry reuses objects that already have the expected size', async () => {
    const r = rig()
    const q = req()
    r.objects.set(`${UID}/r/main.webp`, q.main.length)
    await uploadImage(r.deps, q)
    expect(r.calls).toEqual(['reserve', 'put:thumb.webp', `finalize:${q.main.length}:64`])
  })
  it('never overwrites an immutable key holding different bytes', async () => {
    const r = rig()
    r.objects.set(`${UID}/r/main.webp`, 3)
    expect(await fails(uploadImage(r.deps, req()))).toBe('storage_conflict')
    expect(r.calls).toEqual(['reserve'])
  })
  it('refuses to finalize when the stored size cannot be verified', async () => {
    const r = rig()
    r.store.put = async () => {} // accepted but nothing is stored
    expect(await fails(uploadImage(r.deps, req()))).toBe('storage_verify_failed')
    expect(r.calls.some((c) => c.startsWith('finalize'))).toBe(false)
  })
  it('the same operation key with a different payload stages nothing', async () => {
    const r = rig()
    r.db.reserve = async () => ({
      id: 'r',
      state: 'reserved',
      main_key: `${UID}/r/main.webp`,
      thumb_key: `${UID}/r/thumb.webp`,
      main_bytes: 1234,
      thumb_bytes: 99,
      expires_at: FUTURE(),
    })
    expect(await fails(uploadImage(r.deps, req()))).toBe('operation_conflict')
    expect(r.objects.size).toBe(0)
  })
  it('an expired or released reservation cannot be completed', async () => {
    for (const o of [
      { expires_at: new Date(Date.now() - 1000).toISOString() },
      { state: 'cleaning' as const },
      { state: 'released' as const },
    ]) {
      const r = rig(o)
      expect(await fails(uploadImage(r.deps, req()))).toBe('reservation_expired')
      expect(r.calls).toEqual(['reserve'])
    }
  })
  it('a committed reservation replays without touching storage', async () => {
    const r = rig({ state: 'committed' })
    const out = await uploadImage(r.deps, req())
    expect(out.replayed).toBe(true)
    expect(r.calls.map((c) => c.split(':')[0])).toEqual(['reserve', 'finalize'])
  })
})

describe('statusFor', () => {
  it('maps stable reasons to HTTP statuses', () => {
    expect(statusFor('item_limit')).toBe(409)
    expect(statusFor('global_limit')).toBe(503)
    expect(statusFor('rate_limited')).toBe(429)
    expect(statusFor('forbidden')).toBe(403)
    expect(statusFor('whatever')).toBe(500)
  })
})

describe('cleanupExpired', () => {
  const resv = (id: string): Reservation => ({
    id,
    state: 'cleaning',
    main_key: `u/${id}/main.webp`,
    thumb_key: `u/${id}/thumb.webp`,
    main_bytes: 1,
    thumb_bytes: 1,
    expires_at: '',
  })
  it('releases only after deletion is confirmed', async () => {
    const released: string[] = []
    const objects = new Set(['u/a/main.webp', 'u/a/thumb.webp'])
    const store: ObjectStore = {
      size: async (k) => (objects.has(k) ? 1 : null),
      put: async () => {},
      remove: async (ks) => ks.forEach((k) => objects.delete(k)),
    }
    const out = await cleanupExpired({
      store,
      db: { claim: async () => [resv('a')], release: async (id) => void released.push(id) },
    })
    expect(out).toEqual({ claimed: 1, released: 1, failed: 0 })
    expect(released).toEqual(['a'])
  })
  it('keeps capacity charged when removal fails or objects remain', async () => {
    const released: string[] = []
    const broken: ObjectStore = {
      size: async () => 1,
      put: async () => {},
      remove: async () => {
        throw new Error('boom')
      },
    }
    const lying: ObjectStore = { size: async () => 1, put: async () => {}, remove: async () => {} } // reports success but the object is still there
    for (const store of [broken, lying]) {
      const out = await cleanupExpired({
        store,
        db: { claim: async () => [resv('a'), resv('b')], release: async (id) => void released.push(id) },
      })
      expect(out).toEqual({ claimed: 2, released: 0, failed: 2 })
    }
    expect(released).toEqual([])
  })
})

describe('cleanupAssets', () => {
  const asset = { id: 'a', main_key: 'o/a/main.webp', thumb_key: 'o/a/thumb.webp' }
  it('releases capacity only after both objects are confirmed gone', async () => {
    const { cleanupAssets } = await import('../../../../supabase/functions/_shared/upload')
    const objects = new Map([
      [asset.main_key, 1],
      [asset.thumb_key, 1],
    ])
    const released: string[] = []
    const store: ObjectStore = {
      size: async (k) => objects.get(k) ?? null,
      put: async () => undefined,
      remove: async (keys) => keys.forEach((k) => objects.delete(k)),
    }
    const out = await cleanupAssets({
      store,
      db: { claim: async () => [asset], release: async (id) => void released.push(id) },
    })
    expect(out).toEqual({ claimed: 1, released: 1, failed: 0 })
    expect(released).toEqual(['a'])
  })
  it('keeps capacity charged when deletion fails or the object is still there', async () => {
    const { cleanupAssets } = await import('../../../../supabase/functions/_shared/upload')
    const released: string[] = []
    const failing: ObjectStore = {
      size: async () => 1,
      put: async () => undefined,
      remove: async () => Promise.reject(new Error('x')),
    }
    const lying: ObjectStore = {
      size: async () => 1,
      put: async () => undefined,
      remove: async () => undefined,
    }
    for (const store of [failing, lying]) {
      const out = await cleanupAssets({
        store,
        db: { claim: async () => [asset], release: async (id) => void released.push(id) },
      })
      expect(out).toEqual({ claimed: 1, released: 0, failed: 1 })
    }
    expect(released).toEqual([])
  })
})
