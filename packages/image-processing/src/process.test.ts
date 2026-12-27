import { describe, expect, it } from 'vitest'
import { parseWebp } from '../../../supabase/functions/_shared/webp'
import { encodePreview, encodeVariants, encodeWebp, LIMITS } from './encode'
import { make, type Rgba } from './pixels'
import { applyOps, NO_OPS, prepareFromPixels, sha256Hex } from './process'

const noise = (w: number, h: number, alpha = 255): Rgba => {
  const img = make(w, h)
  let s = 12345
  for (let i = 0; i < w * h; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    img.data.set([s & 255, (s >> 8) & 255, (s >> 16) & 255, alpha], i * 4)
  }
  return img
}
const HASH = 'a'.repeat(64)

describe('applyOps', () => {
  it('applies crop, rotate, flip and trim in that order', () => {
    const img = make(4, 2)
    img.data.set([1, 1, 1, 255], 4 * 4) // pixel (0,1)
    const out = applyOps(img, {
      turns: 1,
      flip: false,
      trim: true,
      crop: { x: 0, y: 0, width: 4, height: 2 },
    })
    expect([out.width, out.height]).toEqual([1, 1])
  })
  it('is the identity with no operations', () => {
    const img = noise(3, 3)
    expect(applyOps(img, NO_OPS)).toBe(img)
  })
})

describe('encoding contract with the server parser', () => {
  it('writes real WebP that the upload handler accepts, with alpha preserved', async () => {
    const out = await prepareFromPixels(noise(40, 30, 128), NO_OPS, HASH)
    const main = parseWebp(out.main.bytes)
    expect([main.width, main.height]).toEqual([40, 30])
    expect(main.hasAlpha).toBe(true)
    expect(out.hasAlpha).toBe(true)
    expect(String.fromCharCode(...out.main.bytes.slice(0, 4))).toBe('RIFF')
    expect(parseWebp(out.thumb.bytes).hasAlpha).toBe(true)
  })
  it('an opaque image carries no alpha and is flagged', async () => {
    const out = await prepareFromPixels(noise(40, 30), NO_OPS, HASH)
    expect(out.hasAlpha).toBe(false)
    expect(out.sourceOpaque).toBe(true)
    expect(parseWebp(out.main.bytes).hasAlpha).toBe(false)
  })
  it('limits sizes: main 1536, thumbnail 384, and byte caps', async () => {
    const { main, thumb } = await encodeVariants(noise(2000, 1000))
    expect(Math.max(main.width, main.height)).toBeLessThanOrEqual(LIMITS.mainSide)
    expect(Math.max(thumb.width, thumb.height)).toBeLessThanOrEqual(LIMITS.thumbSide)
    expect(main.bytes.length).toBeLessThanOrEqual(LIMITS.mainBytes)
    expect(thumb.bytes.length).toBeLessThanOrEqual(LIMITS.thumbBytes)
    expect(parseWebp(main.bytes).width).toBe(main.width)
  }, 60_000)
  it('shrinks detailed images until they fit the byte budget', async () => {
    const { main } = await encodeVariants(noise(1536, 1536)) // incompressible noise exceeds 500 KiB at full size
    expect(main.bytes.length).toBeLessThanOrEqual(LIMITS.mainBytes)
    expect(main.width).toBeLessThan(1536)
  }, 120_000)
  it('judges opacity on the source, so trimming a transparent sprite does not make it opaque', async () => {
    const sprite = make(10, 10)
    sprite.data.set([9, 9, 9, 255], (5 * 10 + 5) * 4)
    const out = await prepareFromPixels(sprite, { ...NO_OPS, trim: true }, HASH)
    expect([out.main.width, out.main.height]).toEqual([1, 1])
    expect(out.hasAlpha).toBe(false) // the stored pixel is opaque
    expect(out.sourceOpaque).toBe(false) // but the chosen file was not
  })
  it('rejects an edit that leaves nothing', async () => {
    await expect(
      prepareFromPixels(make(4, 4), { ...NO_OPS, crop: { x: 9, y: 9, width: 1, height: 1 } }, HASH),
    ).rejects.toThrow('empty_crop')
  })
  it('rejects an image with no pixels', async () => {
    await expect(prepareFromPixels(make(0, 0), NO_OPS, HASH)).rejects.toThrow('empty_image')
  })
  it('hashes source bytes with SHA-256', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc').buffer as ArrayBuffer)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })
  it('encodeWebp output is deterministic for the same input', async () => {
    const a = await encodeWebp(noise(16, 16), 75)
    const b = await encodeWebp(noise(16, 16), 75)
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
  })
})

describe('outfit preview encoding', () => {
  it('fits 768 px and 384 px, stays under the byte budgets, keeps alpha and is accepted by the server parser', async () => {
    const { main, thumb } = await encodePreview(noise(1000, 800, 200))
    const m = parseWebp(main.bytes)
    const t = parseWebp(thumb.bytes)
    expect(Math.max(m.width, m.height)).toBe(LIMITS.previewSide)
    expect(Math.max(t.width, t.height)).toBe(LIMITS.thumbSide)
    expect(main.bytes.length).toBeLessThanOrEqual(LIMITS.mainBytes)
    expect(thumb.bytes.length).toBeLessThanOrEqual(LIMITS.thumbBytes)
    expect(m.hasAlpha).toBe(true)
  })
  it('never enlarges a small rendering', async () => {
    const { main } = await encodePreview(noise(120, 150))
    expect([parseWebp(main.bytes).width, parseWebp(main.bytes).height]).toEqual([120, 150])
  })
})
