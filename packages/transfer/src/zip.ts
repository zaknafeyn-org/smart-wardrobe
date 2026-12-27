import { Inflate } from 'fflate'
import { TransferError } from './csv'

const MiB = 1024 * 1024
export interface ZipLimits {
  entries: number
  archiveBytes: number
  fileBytes: number
  totalBytes: number
  manifestBytes: number
}
/** docs/IMPORT_EXPORT.md: 20 MiB per source, proposed 200 MiB compressed and 400 MiB inflated in total. */
export const DEFAULT_LIMITS: ZipLimits = {
  entries: 500,
  archiveBytes: 200 * MiB,
  fileBytes: 20 * MiB,
  totalBytes: 400 * MiB,
  manifestBytes: 5 * MiB,
}

export interface ZipEntry {
  /** Normalized path inside the archive. */
  path: string
  size: number
  compressedSize: number
  method: number
  offset: number
}

const NESTED = /\.(zip|7z|rar|gz|tgz|tar|bz2|xz|jar|war|iso|dmg)$/i
const EXECUTABLE = /\.(exe|dll|msi|bat|cmd|com|scr|ps1|sh|app|apk|bin|so|dylib|vbs|jar)$/i
const JUNK = /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$)/

const u16 = (d: DataView, o: number) => d.getUint16(o, true)
const u32 = (d: DataView, o: number) => d.getUint32(o, true)

/** A path inside the archive in one canonical spelling, or a refusal. Directories end with `/` and are handled by the caller. */
export function normalizePath(raw: string): string {
  if (raw.includes('\0') || raw.includes('\\')) throw new TransferError('unsafe_path', raw)
  if (raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) throw new TransferError('unsafe_path', raw)
  const parts = raw.split('/').filter((p, i, a) => p !== '' && !(p === '.' && a.length > 1))
  if (parts.some((p) => p === '..' || p === '.')) throw new TransferError('unsafe_path', raw)
  return parts.join('/').normalize('NFC')
}
export const foldKey = (p: string) => p.normalize('NFC').toLowerCase()

/**
 * Reads the central directory and applies the policy before a single byte is inflated. Everything unsafe refuses the whole
 * archive: it is never partly trusted.
 */
export function scanZip(bytes: Uint8Array, limits: ZipLimits = DEFAULT_LIMITS): ZipEntry[] {
  if (bytes.length > limits.archiveBytes) throw new TransferError('archive_too_large')
  if (bytes.length < 22) throw new TransferError('not_a_zip')
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (u32(d, i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new TransferError('not_a_zip')
  if (eocd >= 20 && u32(d, eocd - 20) === 0x07064b50) throw new TransferError('zip64_unsupported')
  const total = u16(d, eocd + 10)
  const cdSize = u32(d, eocd + 12)
  const cdOffset = u32(d, eocd + 16)
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff)
    throw new TransferError('zip64_unsupported')
  if (u16(d, eocd + 4) !== 0 || u16(d, eocd + 6) !== 0) throw new TransferError('multi_disk')
  if (total > limits.entries) throw new TransferError('too_many_entries', String(total))
  if (cdOffset + cdSize > eocd) throw new TransferError('archive_inconsistent')

  const dec = new TextDecoder('utf-8')
  const out: ZipEntry[] = []
  const seen = new Set<string>()
  let declared = 0
  let p = cdOffset
  for (let n = 0; n < total; n++) {
    if (p + 46 > bytes.length || u32(d, p) !== 0x02014b50) throw new TransferError('archive_inconsistent')
    const madeBy = u16(d, p + 4)
    const flags = u16(d, p + 8)
    const method = u16(d, p + 10)
    const comp = u32(d, p + 20)
    const size = u32(d, p + 24)
    const nameLen = u16(d, p + 28)
    const extraLen = u16(d, p + 30)
    const commentLen = u16(d, p + 32)
    const attrs = u32(d, p + 38)
    const offset = u32(d, p + 42)
    const nameEnd = p + 46 + nameLen
    if (nameEnd > bytes.length) throw new TransferError('archive_inconsistent')
    const rawName = dec.decode(bytes.subarray(p + 46, nameEnd))
    p = nameEnd + extraLen + commentLen
    if (JUNK.test(rawName)) continue
    const isDir = rawName.endsWith('/')
    const path = normalizePath(rawName)
    if (isDir) continue
    if (flags & 0x1 || flags & 0x40) throw new TransferError('encrypted_entry', path)
    const unixMode = madeBy >> 8 === 3 ? (attrs >>> 16) & 0o170000 : 0
    if (unixMode === 0o120000) throw new TransferError('symlink_entry', path)
    if (unixMode !== 0 && unixMode !== 0o100000) throw new TransferError('special_entry', path)
    if (comp === 0xffffffff || size === 0xffffffff || offset === 0xffffffff)
      throw new TransferError('zip64_unsupported')
    if (method !== 0 && method !== 8) throw new TransferError('unsupported_compression', path)
    if (NESTED.test(path)) throw new TransferError('nested_archive', path)
    if (EXECUTABLE.test(path)) throw new TransferError('unexpected_format', path)
    const key = foldKey(path)
    if (seen.has(key)) throw new TransferError('duplicate_path', path)
    seen.add(key)
    const cap = path.toLowerCase() === 'manifest.csv' ? limits.manifestBytes : limits.fileBytes
    if (size > cap) throw new TransferError('entry_too_large', path)
    declared += size
    if (declared > limits.totalBytes) throw new TransferError('archive_too_large')
    out.push({ path, size, compressedSize: comp, method, offset })
  }
  return out
}

/** Magic bytes that mean "not a picture": another archive or something executable. */
export function sniffForbidden(b: Uint8Array): 'nested_archive' | 'unexpected_format' | null {
  if (b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5)) return 'nested_archive'
  if (b[0] === 0x1f && b[1] === 0x8b) return 'nested_archive'
  if (b[0] === 0x37 && b[1] === 0x7a && b[2] === 0xbc && b[3] === 0xaf) return 'nested_archive'
  if (b[0] === 0x4d && b[1] === 0x5a) return 'unexpected_format' // PE
  if (b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46) return 'unexpected_format' // ELF
  if (b[0] === 0x23 && b[1] === 0x21) return 'unexpected_format' // #!
  const m = ((b[0] ?? 0) << 24) | ((b[1] ?? 0) << 16) | ((b[2] ?? 0) << 8) | (b[3] ?? 0)
  if ([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe].includes(m >>> 0))
    return 'unexpected_format'
  return null
}
export type ImageFormat = 'png' | 'jpeg' | 'webp' | 'gif' | 'heic' | 'avif'
/** What the browser decoder is asked to read; anything else is a row problem, not an archive problem. */
export function sniffImage(b: Uint8Array): ImageFormat | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'gif'
  const s = (from: number, n: number) => String.fromCharCode(...Array.from(b.subarray(from, from + n)))
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'webp'
  if (s(4, 4) === 'ftyp') {
    const brand = s(8, 4)
    if (brand === 'avif' || brand === 'avis') return 'avif'
    if (['heic', 'heix', 'mif1', 'msf1', 'hevc'].includes(brand)) return 'heic'
  }
  return null
}

/**
 * Inflates one entry. The bytes actually produced are counted and inflating stops at `max`; an entry that produces a
 * different number of bytes than the archive declared is refused, so a lying header cannot hide a bomb.
 */
export function readEntry(bytes: Uint8Array, e: ZipEntry, max: number): Uint8Array {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (e.offset + 30 > bytes.length || u32(d, e.offset) !== 0x04034b50)
    throw new TransferError('archive_inconsistent')
  const start = e.offset + 30 + u16(d, e.offset + 26) + u16(d, e.offset + 28)
  const end = start + e.compressedSize
  if (end > bytes.length) throw new TransferError('archive_inconsistent')
  const data = bytes.subarray(start, end)
  const limit = Math.min(max, e.size + 0) // never beyond the declared size
  if (e.method === 0) {
    if (data.length !== e.size || e.size > max) throw new TransferError('archive_inconsistent', e.path)
    return data.slice()
  }
  const chunks: Uint8Array[] = []
  let total = 0
  let over = false
  const inf = new Inflate((chunk) => {
    total += chunk.length
    if (total > limit) {
      over = true
      return
    }
    chunks.push(chunk)
  })
  const STEP = 64 * 1024
  try {
    for (let i = 0; i < data.length && !over; i += STEP)
      inf.push(data.subarray(i, i + STEP), i + STEP >= data.length)
  } catch {
    throw new TransferError('corrupt_entry', e.path)
  }
  if (over) throw new TransferError(total > max ? 'entry_too_large' : 'archive_inconsistent', e.path)
  if (total !== e.size) throw new TransferError('archive_inconsistent', e.path)
  const out = new Uint8Array(total)
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}
