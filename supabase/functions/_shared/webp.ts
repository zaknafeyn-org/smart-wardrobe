// Pure WebP header reader. No Deno or Node globals so Vitest can fuzz it. Reads only the headers; it never decodes pixels.
export class UploadError extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
  ) {
    super(code)
  }
}

export type WebpInfo = {
  width: number
  height: number
  hasAlpha: boolean
  format: 'lossy' | 'lossless' | 'extended'
}

const ascii = (b: Uint8Array, at: number, s: string) =>
  s.split('').every((c, i) => b[at + i] === c.charCodeAt(0))
const le32 = (b: Uint8Array, at: number) =>
  (b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16) | (b[at + 3]! << 24)) >>> 0
const le24 = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16)

/** Throws `invalid_image` for anything that is not a complete, static WebP. */
export function parseWebp(b: Uint8Array): WebpInfo {
  const bad = (): never => {
    throw new UploadError('invalid_image', 422)
  }
  if (b.length < 25 || !ascii(b, 0, 'RIFF') || !ascii(b, 8, 'WEBP')) bad()
  if (le32(b, 4) !== b.length - 8) bad() // truncated or padded with trailing bytes
  const fourcc = String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!)
  const size = le32(b, 16)
  if (size > b.length - 20) bad()

  let info: WebpInfo
  if (fourcc === 'VP8 ') {
    if (size < 10 || (b[20]! & 1) !== 0 || b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) bad() // key frame start code
    info = {
      width: (b[26]! | (b[27]! << 8)) & 0x3fff,
      height: (b[28]! | (b[29]! << 8)) & 0x3fff,
      hasAlpha: false,
      format: 'lossy',
    }
  } else if (fourcc === 'VP8L') {
    if (size < 5 || b[20] !== 0x2f) bad()
    const bits = le32(b, 21)
    info = {
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1,
      hasAlpha: ((bits >>> 28) & 1) === 1,
      format: 'lossless',
    }
  } else if (fourcc === 'VP8X') {
    if (size < 10) bad()
    const flags = b[20]!
    if ((flags & 0x02) !== 0) bad() // animation is out of scope
    info = {
      width: le24(b, 24) + 1,
      height: le24(b, 27) + 1,
      hasAlpha: (flags & 0x10) !== 0,
      format: 'extended',
    }
  } else {
    return bad()
  }
  if (info.width < 1 || info.height < 1) bad()
  return info
}
