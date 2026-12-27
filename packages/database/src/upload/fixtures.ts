// Synthetic WebP containers (headers only plus padding). Built at test time; no photographs are ever committed.
const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255)
const tag = (s: string) => Array.from(s, (c) => c.charCodeAt(0))

function riff(chunk: number[]): Uint8Array {
  const body = [...tag('WEBP'), ...chunk]
  return Uint8Array.from([...tag('RIFF'), ...le(body.length, 4), ...body])
}
const pad = (payload: number[], total: number) =>
  payload.length >= total ? payload : [...payload, ...new Array(total - payload.length).fill(0)]
const chunk = (fourcc: string, payload: number[]) => [...tag(fourcc), ...le(payload.length, 4), ...payload]

export type Shape = { w: number; h: number; alpha?: boolean; bytes?: number }

export const lossless = ({ w, h, alpha = false, bytes = 64 }: Shape) =>
  riff(
    chunk(
      'VP8L',
      pad([0x2f, ...le((w - 1) | ((h - 1) << 14) | ((alpha ? 1 : 0) << 28), 4)], Math.max(5, bytes - 20)),
    ),
  )

export const lossy = ({ w, h, bytes = 64 }: Shape) =>
  riff(
    chunk(
      'VP8 ',
      pad([0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a, ...le(w, 2), ...le(h, 2)], Math.max(10, bytes - 20)),
    ),
  )

export const extended = ({ w, h, alpha = false, bytes = 64 }: Shape, animated = false) =>
  riff(
    chunk(
      'VP8X',
      pad(
        [(alpha ? 0x10 : 0) | (animated ? 0x02 : 0), 0, 0, 0, ...le(w - 1, 3), ...le(h - 1, 3)],
        Math.max(10, bytes - 20),
      ),
    ),
  )

export const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(60).fill(7)])
