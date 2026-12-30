/** The small part of PNG the factory needs: 8-bit RGB or RGBA, not interlaced. */
import { crc32, deflateSync, inflateSync } from 'node:zlib'

const signature = Buffer.from('89504e470d0a1a0a', 'hex')
const max = { width: 1280, height: 2400 }

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data])
  const [length, crc] = [Buffer.alloc(4), Buffer.alloc(4)]
  length.writeUInt32BE(data.length)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

/** `rows` holds one filter byte before each row. */
export function encodePng(width, height, rows, channels = 4) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, channels === 4 ? 6 : 2], 8)
  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function unfilter(rows, height, stride, channels) {
  const pixels = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const from = y * (stride + 1)
    const filter = rows[from]
    if (filter > 4) throw new Error('Invalid picture.')
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x
      const left = x >= channels ? pixels[at - channels] : 0
      const up = y ? pixels[at - stride] : 0
      const corner = y && x >= channels ? pixels[at - stride - channels] : 0
      let guess = 0
      if (filter === 1) guess = left
      else if (filter === 2) guess = up
      else if (filter === 3) guess = (left + up) >> 1
      else if (filter === 4) {
        const estimate = left + up - corner
        const [a, b, c] = [left, up, corner].map((value) => Math.abs(estimate - value))
        guess = a <= b && a <= c ? left : b <= c ? up : corner
      }
      pixels[at] = rows[from + 1 + x] + guess
    }
  }
  return pixels
}

/** Decodes an untrusted picture. `clean` is encoded again here, so nothing but its pixels survives. */
export function decodePng(file) {
  if (!file.subarray(0, 8).equals(signature)) throw new Error('Invalid picture.')
  let header
  const data = []
  for (let at = 8; at + 12 <= file.length;) {
    const length = file.readUInt32BE(at)
    const type = file.toString('latin1', at + 4, at + 8)
    if (at + 12 + length > file.length) throw new Error('Invalid picture.')
    const body = file.subarray(at + 8, at + 8 + length)
    if (type === 'IHDR') header ??= body
    if (type === 'IDAT') data.push(body)
    at += 12 + length
  }
  if (header?.length !== 13) throw new Error('Invalid picture.')
  const [width, height] = [header.readUInt32BE(0), header.readUInt32BE(4)]
  const channels = { 2: 3, 6: 4 }[header[9]]
  if (!width || !height || width > max.width || height > max.height || header[8] !== 8 || header[12]) {
    throw new Error('Unsupported picture.')
  }
  if (!channels) throw new Error('Unsupported picture.')
  const stride = width * channels
  const size = (stride + 1) * height
  const rows = inflateSync(Buffer.concat(data), { maxOutputLength: size })
  if (rows.length !== size) throw new Error('Invalid picture.')
  const pixels = unfilter(rows, height, stride, channels)
  return { width, height, channels, pixels, clean: encodePng(width, height, rows, channels) }
}

/** Rendering the same page twice can differ by a rounding step, which no one can see. */
const visible = 8

/** The share of the picture that looks different, from 0 to 1. */
export function difference(a, b) {
  if (a.width !== b.width || a.height !== b.height || a.channels !== b.channels) return 1
  let changed = 0
  for (let at = 0; at < a.pixels.length; at += a.channels) {
    for (let c = 0; c < a.channels; c++) {
      if (Math.abs(a.pixels[at + c] - b.pixels[at + c]) > visible) {
        changed++
        break
      }
    }
  }
  return changed / (a.width * a.height)
}
