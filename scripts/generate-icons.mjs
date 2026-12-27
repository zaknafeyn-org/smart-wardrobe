// Draws the app icons procedurally (a hanger on ink): no photographs, no brand marks. Run: node scripts/generate-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import zlib from 'node:zlib'

const INK = [0x20, 0x20, 0x1e]
const PAPER = [0xfa, 0xf9, 0xf6]

function png(size, glyphScale) {
  const rows = []
  const c = size / 2
  const s = size * glyphScale // the glyph spans s pixels
  // hanger: a hook (arc) above a triangle with a base line, all in a unit square centred on the icon
  const seg = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax,
      dy = by - ay
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
  }
  const half = s * 0.5
  const w = Math.max(1.5, s * 0.045) // stroke half-width
  const P = (u, v) => [c + (u - 0.5) * s, c + (v - 0.5) * s]
  const apex = P(0.5, 0.36),
    left = P(0.04, 0.8),
    right = P(0.96, 0.8)
  const hookC = P(0.5, 0.2),
    hookR = s * 0.1
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4)
    for (let x = 0; x < size; x++) {
      // 3x3 supersampling for smooth edges
      let cover = 0
      for (let sy = 0; sy < 3; sy++)
        for (let sx = 0; sx < 3; sx++) {
          const px = x + (sx + 0.5) / 3,
            py = y + (sy + 0.5) / 3
          const d = Math.min(
            seg(px, py, ...apex, ...left),
            seg(px, py, ...apex, ...right),
            seg(px, py, ...left, ...right),
            seg(px, py, ...apex, apex[0], hookC[1] + hookR),
          )
          const ang = Math.atan2(py - hookC[1], px - hookC[0])
          const ring = Math.abs(Math.hypot(px - hookC[0], py - hookC[1]) - hookR)
          const hook = ring <= w && ang > -Math.PI * 0.95 && ang < Math.PI * 0.4 ? ring : Infinity
          if (Math.min(d, hook) <= w) cover++
        }
      const a = cover / 9
      const o = 1 + x * 4
      for (let k = 0; k < 3; k++) row[o + k] = Math.round(INK[k] * (1 - a) + PAPER[k] * a)
      row[o + 3] = 255
    }
    rows.push(row)
  }
  void half
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(zlib.crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(size, 0)
  head.writeUInt32BE(size, 4)
  head[8] = 8
  head[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const out = new URL('../apps/web/public/icons/', import.meta.url)
mkdirSync(out, { recursive: true })
// "any" icons fill most of the square; the maskable one keeps the glyph inside the central 60% safe zone.
for (const [name, size, scale] of [
  ['icon-192.png', 192, 0.72],
  ['icon-512.png', 512, 0.72],
  ['maskable-512.png', 512, 0.5],
  ['apple-touch-icon.png', 180, 0.66],
])
  writeFileSync(new URL(name, out), png(size, scale))
console.log('icons written')
