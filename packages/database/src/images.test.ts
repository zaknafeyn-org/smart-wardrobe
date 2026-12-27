import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import type { AppClient } from './client'
import { countAssetsWithSourceHash, downloadThumbnail, uploadItemImage, UploadFailure } from './images'

const payload = {
  operationKey: 'k',
  main: new Uint8Array([1]),
  thumb: new Uint8Array([2]),
  sourceHash: 'h',
  categoryId: 'c',
  subcategoryId: null,
  name: null,
}
const clientWith = (invoke: () => Promise<unknown>) => ({ functions: { invoke } }) as unknown as AppClient
const http = (status: number, body: unknown) =>
  new FunctionsHttpError(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }))
const code = async (p: Promise<unknown>) =>
  await p.then(
    () => 'ok',
    (e: unknown) => (e instanceof UploadFailure ? e.code : 'other'),
  )

describe('uploadItemImage', () => {
  it('returns the created ids and sends only the optimized files and metadata', async () => {
    let sent: FormData | undefined
    const c = clientWith(async () => ({ data: { itemId: 'i', assetId: 'a', replayed: false }, error: null }))
    ;(c.functions as unknown as { invoke: (n: string, o: { body: FormData }) => Promise<unknown> }).invoke =
      async (_n, o) => {
        sent = o.body
        return { data: { itemId: 'i', assetId: 'a' }, error: null }
      }
    expect(await uploadItemImage(c, { ...payload, subcategoryId: 's', name: 'Shirt' })).toEqual({
      itemId: 'i',
      assetId: 'a',
    })
    expect([...sent!.keys()].sort()).toEqual([
      'category_id',
      'main',
      'name',
      'operation_key',
      'source_hash',
      'subcategory_id',
      'thumb',
    ])
    expect((sent!.get('main') as File).type).toBe('image/webp')
  })
  it('omits empty optional fields', async () => {
    let sent: FormData | undefined
    const c = {
      functions: {
        invoke: async (_n: string, o: { body: FormData }) => (
          (sent = o.body),
          { data: { itemId: 'i', assetId: 'a' }, error: null }
        ),
      },
    } as unknown as AppClient
    await uploadItemImage(c, payload)
    expect(sent!.has('subcategory_id')).toBe(false)
    expect(sent!.has('name')).toBe(false)
  })
  it.each([
    'item_limit',
    'byte_limit',
    'global_limit',
    'rate_limited',
    'invalid_image',
    'invalid_category',
    'reservation_expired',
    'unauthenticated',
    'payload_too_large',
  ])('maps the %s response to its stable code', async (c) => {
    expect(
      await code(
        uploadItemImage(
          clientWith(async () => ({ data: null, error: http(409, { error: c }) })),
          payload,
        ),
      ),
    ).toBe(c)
  })
  it('maps unknown, malformed and network failures without leaking server text', async () => {
    expect(
      await code(
        uploadItemImage(
          clientWith(async () => ({ data: null, error: http(500, { error: 'secret detail' }) })),
          payload,
        ),
      ),
    ).toBe('upload_failed')
    expect(
      await code(
        uploadItemImage(
          clientWith(async () => ({ data: null, error: http(502, 'not json') })),
          payload,
        ),
      ),
    ).toBe('upload_failed')
    expect(
      await code(
        uploadItemImage(
          clientWith(async () => ({ data: null, error: new FunctionsFetchError(new Error('offline')) })),
          payload,
        ),
      ),
    ).toBe('network')
    expect(
      await code(
        uploadItemImage(
          clientWith(async () => ({ data: null, error: new Error('x') })),
          payload,
        ),
      ),
    ).toBe('upload_failed')
  })
  it('rejects a success response without ids', async () => {
    expect(
      await code(
        uploadItemImage(
          clientWith(async () => ({ data: {}, error: null })),
          payload,
        ),
      ),
    ).toBe('upload_failed')
  })
})

describe('asset reads', () => {
  const table = (result: unknown) => ({
    select: () => {
      // eq() chains: the duplicate count filters by hash and by active state
      type Chain = Promise<unknown> & { single: () => Promise<unknown>; eq: () => Chain }
      const chain: Chain = Object.assign(Promise.resolve(result), {
        single: async () => result,
        eq: () => chain,
      })
      return { eq: () => chain }
    },
  })
  it('counts duplicates and fails closed', async () => {
    expect(
      await countAssetsWithSourceHash(
        { from: () => table({ count: 2, error: null }) } as unknown as AppClient,
        'h',
      ),
    ).toBe(2)
    expect(
      await countAssetsWithSourceHash(
        { from: () => table({ count: null, error: null }) } as unknown as AppClient,
        'h',
      ),
    ).toBe(0)
    expect(
      await code(
        countAssetsWithSourceHash(
          { from: () => table({ count: null, error: {} }) } as unknown as AppClient,
          'h',
        ),
      ),
    ).toBe('upload_failed')
  })
  it('downloads the thumbnail through the bucket and fails closed', async () => {
    const mk = (assetErr: boolean, dlErr: boolean) =>
      ({
        from: () =>
          table({ data: assetErr ? null : { thumb_key: 'u/r/thumb.webp' }, error: assetErr ? {} : null }),
        storage: {
          from: () => ({
            download: async () =>
              dlErr ? { data: null, error: {} } : { data: new Blob(['x']), error: null },
          }),
        },
      }) as unknown as AppClient
    expect((await downloadThumbnail(mk(false, false), 'a')).size).toBe(1)
    expect(await code(downloadThumbnail(mk(true, false), 'a'))).toBe('upload_failed')
    expect(await code(downloadThumbnail(mk(false, true), 'a'))).toBe('upload_failed')
  })
})
