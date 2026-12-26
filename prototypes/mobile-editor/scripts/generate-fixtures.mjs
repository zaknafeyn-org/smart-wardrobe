// Deterministic transparent RGBA fixtures. No dependencies: PNG encoded with node:zlib.
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'fixtures')
mkdirSync(out, { recursive: true })

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4)
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// Hue -> RGB, deterministic palette
const hsl = (h, s, l) => {
  const a = s * Math.min(l, 1 - l)
  const f = (n) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return [f(0), f(8), f(4)]
}

// Sizes mix squares, tall (dress-like) and wide (belt/scarf-like) assets.
const SIZES = [
  [1536, 1536],
  [1024, 1536],
  [1536, 1024],
]
const COUNT = 30
const manifest = []
for (let i = 0; i < COUNT; i++) {
  const [w, h] = SIZES[i % SIZES.length]
  const rgba = Buffer.alloc(w * h * 4)
  const [r, g, b] = hsl((i * 47) % 360, 0.65, 0.5)
  const rx = w * 0.42
  const ry = h * 0.42
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / rx
      const dy = (y - h / 2) / ry
      // Superellipse silhouette (exponent varies per fixture); soft 4px alpha edge.
      const n = 2 + (i % 5)
      const d = Math.pow(Math.abs(dx), n) + Math.pow(Math.abs(dy), n)
      const edge = Math.max(0, Math.min(1, (1 - d) * (Math.min(rx, ry) / 3)))
      // Asymmetric marker (dark notch at top-left of shape) so rotation/flip are visible.
      const marker = dx < -0.2 && dy < -0.5 && dx > -0.6 && d < 1
      const p = (y * w + x) * 4
      rgba[p] = marker ? 20 : r
      rgba[p + 1] = marker ? 20 : g
      rgba[p + 2] = marker ? 20 : b
      rgba[p + 3] = Math.round(edge * 255)
    }
  }
  const id = `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`
  const file = `garment-${String(i + 1).padStart(2, '0')}.png`
  writeFileSync(join(out, file), png(w, h, rgba))
  manifest.push({ id, file, width: w, height: h })
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log(`wrote ${COUNT} fixtures to ${out}`)
