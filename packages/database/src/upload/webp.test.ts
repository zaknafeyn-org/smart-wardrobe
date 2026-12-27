import { describe, expect, it } from 'vitest'
import { parseWebp, UploadError } from '../../../../supabase/functions/_shared/webp'
import { extended, lossless, lossy, PNG } from './fixtures'

const code = (f: () => unknown) => {
  try {
    f()
  } catch (e) {
    return e instanceof UploadError ? e.code : `other:${String(e)}`
  }
  return 'ok'
}

describe('parseWebp', () => {
  it('reads a lossless image with and without alpha', () => {
    expect(parseWebp(lossless({ w: 800, h: 600, alpha: true }))).toEqual({
      width: 800,
      height: 600,
      hasAlpha: true,
      format: 'lossless',
    })
    expect(parseWebp(lossless({ w: 1, h: 1000 })).hasAlpha).toBe(false)
  })
  it('reads a lossy image (never has alpha) and an extended image', () => {
    expect(parseWebp(lossy({ w: 640, h: 480 }))).toEqual({
      width: 640,
      height: 480,
      hasAlpha: false,
      format: 'lossy',
    })
    expect(parseWebp(extended({ w: 1536, h: 1024, alpha: true }))).toEqual({
      width: 1536,
      height: 1024,
      hasAlpha: true,
      format: 'extended',
    })
    expect(parseWebp(extended({ w: 5, h: 5 })).hasAlpha).toBe(false)
  })
  it('rejects non-WebP input, including a PNG with a valid-looking length', () => {
    expect(code(() => parseWebp(PNG))).toBe('invalid_image')
    expect(code(() => parseWebp(new Uint8Array(0)))).toBe('invalid_image')
    expect(code(() => parseWebp(new Uint8Array(200)))).toBe('invalid_image')
  })
  it('rejects animation and unknown chunks', () => {
    expect(code(() => parseWebp(extended({ w: 10, h: 10 }, true)))).toBe('invalid_image')
    const odd = lossy({ w: 4, h: 4 })
    odd.set([0x4a, 0x55, 0x4e, 0x4b], 12) // "JUNK"
    expect(code(() => parseWebp(odd))).toBe('invalid_image')
  })
  it('rejects a wrong RIFF length (truncated or trailing bytes)', () => {
    const ok = lossless({ w: 8, h: 8 })
    expect(code(() => parseWebp(ok.slice(0, ok.length - 1)))).toBe('invalid_image')
    expect(code(() => parseWebp(Uint8Array.from([...ok, 0])))).toBe('invalid_image')
  })
  it('rejects bad frame signatures', () => {
    const a = lossy({ w: 4, h: 4 })
    a[23] = 0
    expect(code(() => parseWebp(a))).toBe('invalid_image')
    const b = lossless({ w: 4, h: 4 })
    b[20] = 0
    expect(code(() => parseWebp(b))).toBe('invalid_image')
    const c = lossy({ w: 4, h: 4 })
    c[20] = 0x11 // inter frame
    expect(code(() => parseWebp(c))).toBe('invalid_image')
  })
  it('rejects a chunk that claims more bytes than exist', () => {
    const a = lossless({ w: 4, h: 4 })
    a[16] = 0xff
    a[17] = 0xff
    expect(code(() => parseWebp(a))).toBe('invalid_image')
  })
  it('rejects a lossy image with zero dimensions and short headers', () => {
    expect(code(() => parseWebp(lossy({ w: 0, h: 10 })))).toBe('invalid_image')
    const short = extended({ w: 4, h: 4 })
    short[16] = 4 // chunk smaller than a VP8X header
    expect(code(() => parseWebp(short))).toBe('invalid_image')
    const s2 = lossless({ w: 4, h: 4 })
    s2[16] = 2
    expect(code(() => parseWebp(s2))).toBe('invalid_image')
    const s3 = lossy({ w: 4, h: 4 })
    s3[16] = 2
    expect(code(() => parseWebp(s3))).toBe('invalid_image')
  })
  it('every truncation fails cleanly and never throws anything else', () => {
    for (const img of [
      lossless({ w: 90, h: 70, alpha: true }),
      lossy({ w: 90, h: 70 }),
      extended({ w: 90, h: 70, alpha: true }),
    ])
      for (let n = 0; n < img.length; n++)
        expect(code(() => parseWebp(img.slice(0, n)))).toBe('invalid_image')
  })
  it('survives 5000 random corruptions without an unexpected exception', () => {
    let s = 987654321
    const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
    const bases = [
      lossless({ w: 300, h: 200, alpha: true }),
      lossy({ w: 300, h: 200 }),
      extended({ w: 300, h: 200, alpha: true }),
    ]
    for (let i = 0; i < 5000; i++) {
      const b = Uint8Array.from(bases[i % 3]!)
      for (let k = 0; k < 1 + Math.floor(rnd() * 4); k++)
        b[Math.floor(rnd() * b.length)] = Math.floor(rnd() * 256)
      const r = code(() => parseWebp(b))
      expect(r === 'ok' || r === 'invalid_image').toBe(true)
    }
  })
})
