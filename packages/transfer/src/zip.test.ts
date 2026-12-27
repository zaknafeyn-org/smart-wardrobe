import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { patchCentral, png, zip, JPEG } from './fixtures'
import {
  DEFAULT_LIMITS,
  normalizePath,
  readEntry,
  scanZip,
  sniffForbidden,
  sniffImage,
  type ZipLimits,
} from './zip'
import { TransferError } from './csv'

const code = (f: () => unknown): string => {
  try {
    f()
  } catch (e) {
    return (e as TransferError).code
  }
  return 'no error'
}

describe('normalizePath', () => {
  it.each(['/etc/passwd', 'C:/x.png', 'a/../b.png', '../x.png', 'a\\b.png', 'a\0b.png'])('refuses %j', (p) =>
    expect(code(() => normalizePath(p))).toBe('unsafe_path'),
  )
  it('accepts nested paths and unifies the unicode form', () => {
    expect(normalizePath('images/a/b.png')).toBe('images/a/b.png')
    expect(normalizePath('./images/x.png')).toBe('images/x.png')
    expect(normalizePath('images/e\u0301.png')).toBe('images/\u00e9.png')
  })
})

describe('scanZip', () => {
  const ok = zip({ 'manifest.csv': 'image,category\n', 'images/a.png': png(1) })
  it('lists the files and ignores directories and OS junk', () => {
    const z = zip({
      'manifest.csv': 'x',
      'images/a.png': png(1),
      'images/': new Uint8Array(),
      '__MACOSX/images/._a.png': png(2),
      '.DS_Store': png(3),
    })
    expect(scanZip(z).map((e) => e.path)).toEqual(['manifest.csv', 'images/a.png'])
  })
  it('refuses what is not an archive', () => {
    expect(code(() => scanZip(new Uint8Array(10)))).toBe('not_a_zip')
    expect(code(() => scanZip(new Uint8Array(100)))).toBe('not_a_zip')
  })
  it('refuses traversal and absolute names', () => {
    expect(code(() => scanZip(zip({ 'manifest.csv': 'x', '../evil.png': png(1) })))).toBe('unsafe_path')
    expect(code(() => scanZip(zip({ 'manifest.csv': 'x', '/abs.png': png(1) })))).toBe('unsafe_path')
  })
  it('refuses two names that normalize to the same path', () => {
    expect(
      code(() => scanZip(zip({ 'manifest.csv': 'x', 'images/A.png': png(1), 'images/a.png': png(2) }))),
    ).toBe('duplicate_path')
    expect(
      code(() =>
        scanZip(zip({ 'manifest.csv': 'x', 'images/\u00e9.png': png(1), 'images/e\u0301.png': png(2) })),
      ),
    ).toBe('duplicate_path')
  })
  it('refuses symlinks and other special files', () => {
    const link = patchCentral(ok, 'images/a.png', (d, at) => {
      d.setUint16(at + 4, (3 << 8) | 20, true)
      d.setUint32(at + 38, (0o120777 << 16) >>> 0, true)
    })
    expect(code(() => scanZip(link))).toBe('symlink_entry')
    const dev = patchCentral(ok, 'images/a.png', (d, at) => {
      d.setUint16(at + 4, (3 << 8) | 20, true)
      d.setUint32(at + 38, (0o060644 << 16) >>> 0, true)
    })
    expect(code(() => scanZip(dev))).toBe('special_entry')
    const reg = patchCentral(ok, 'images/a.png', (d, at) => {
      d.setUint16(at + 4, (3 << 8) | 20, true)
      d.setUint32(at + 38, (0o100644 << 16) >>> 0, true)
    })
    expect(scanZip(reg)).toHaveLength(2)
  })
  it('refuses encrypted entries', () => {
    const enc = patchCentral(ok, 'images/a.png', (d, at) =>
      d.setUint16(at + 8, d.getUint16(at + 8, true) | 1, true),
    )
    expect(code(() => scanZip(enc))).toBe('encrypted_entry')
  })
  it('refuses nested archives and executables by name', () => {
    expect(code(() => scanZip(zip({ 'manifest.csv': 'x', 'inner.zip': png(1) })))).toBe('nested_archive')
    expect(code(() => scanZip(zip({ 'manifest.csv': 'x', 'run.exe': png(1) })))).toBe('unexpected_format')
    expect(code(() => scanZip(zip({ 'manifest.csv': 'x', 'a.sh': png(1) })))).toBe('unexpected_format')
  })
  it('refuses unsupported compression methods', () => {
    const z = patchCentral(ok, 'images/a.png', (d, at) => d.setUint16(at + 10, 12, true))
    expect(code(() => scanZip(z))).toBe('unsupported_compression')
  })
  it('refuses zip64 markers and multi-disk archives', () => {
    const z64 = patchCentral(ok, 'images/a.png', (d, at) => d.setUint32(at + 24, 0xffffffff, true))
    expect(code(() => scanZip(z64))).toBe('zip64_unsupported')
    const multi = ok.slice()
    const eocd = multi.length - 22
    new DataView(multi.buffer).setUint16(eocd + 4, 1, true)
    expect(code(() => scanZip(multi))).toBe('multi_disk')
    const total = ok.slice()
    new DataView(total.buffer).setUint16(total.length - 22 + 10, 0xffff, true)
    expect(code(() => scanZip(total))).toBe('zip64_unsupported')
    const loc = new Uint8Array(ok.length + 20)
    loc.set(ok.subarray(0, ok.length - 22))
    new DataView(loc.buffer).setUint32(ok.length - 22, 0x07064b50, true)
    loc.set(ok.subarray(ok.length - 22), ok.length - 22 + 20)
    expect(code(() => scanZip(loc))).toBe('zip64_unsupported')
  })
  it('refuses a damaged central directory', () => {
    const z = ok.slice()
    const d = new DataView(z.buffer)
    d.setUint32(d.getUint32(z.length - 22 + 16, true), 0, true)
    expect(code(() => scanZip(z))).toBe('archive_inconsistent')
    const off = ok.slice()
    new DataView(off.buffer).setUint32(off.length - 22 + 16, off.length, true)
    expect(code(() => scanZip(off))).toBe('archive_inconsistent')
  })
  it('enforces entry count, archive size, per-file size and total size from the headers', () => {
    const small: ZipLimits = { ...DEFAULT_LIMITS, entries: 1 }
    expect(code(() => scanZip(ok, small))).toBe('too_many_entries')
    expect(code(() => scanZip(ok, { ...DEFAULT_LIMITS, archiveBytes: 10 }))).toBe('archive_too_large')
    expect(code(() => scanZip(ok, { ...DEFAULT_LIMITS, fileBytes: 5 }))).toBe('entry_too_large')
    expect(code(() => scanZip(ok, { ...DEFAULT_LIMITS, manifestBytes: 3 }))).toBe('entry_too_large')
    expect(code(() => scanZip(ok, { ...DEFAULT_LIMITS, totalBytes: 20 }))).toBe('archive_too_large')
  })
})

describe('readEntry', () => {
  it('inflates stored and deflated entries', () => {
    const big = new Uint8Array(50_000).fill(7)
    const z = zipSync({ 'a.png': [big, { level: 6 }], 'b.png': [png(1), { level: 0 }] })
    const [a, b] = scanZip(z)
    expect(readEntry(z, a!, 1e6)).toEqual(big)
    expect(readEntry(z, b!, 1e6)).toEqual(png(1))
  })
  it('stops a bomb whose header lies about its size', () => {
    const bomb = zipSync({ 'a.png': [new Uint8Array(2_000_000), { level: 9 }] })
    const lying = patchCentral(bomb, 'a.png', (d, at) => d.setUint32(at + 24, 10, true))
    const [e] = scanZip(lying)
    expect(e!.size).toBe(10)
    expect(code(() => readEntry(lying, e!, 1e6))).toBe('entry_too_large')
    expect(code(() => readEntry(lying, e!, 5e6))).toBe('archive_inconsistent')
  })
  it('refuses an entry that is larger than the limit even when declared honestly', () => {
    const z = zipSync({ 'a.png': [new Uint8Array(100_000), { level: 9 }] })
    const [e] = scanZip(z)
    expect(code(() => readEntry(z, e!, 1000))).toBe('entry_too_large')
  })
  it('refuses an entry that produces fewer bytes than declared', () => {
    const z = zipSync({ 'a.png': png(1) })
    const liar = patchCentral(z, 'a.png', (d, at) => d.setUint32(at + 24, 500, true))
    const [e] = scanZip(liar)
    expect(code(() => readEntry(liar, e!, 1e6))).toBe('archive_inconsistent')
  })
  it('refuses damaged data and bad offsets', () => {
    const z = zipSync({ 'a.png': [new Uint8Array(5000).fill(1), { level: 6 }] })
    const [e] = scanZip(z)
    const broken = z.slice()
    for (let i = 40; i < 60; i++) broken[i] = 0xff
    expect(['corrupt_entry', 'archive_inconsistent']).toContain(code(() => readEntry(broken, e!, 1e6)))
    expect(code(() => readEntry(z, { ...e!, offset: 5 }, 1e6))).toBe('archive_inconsistent')
    expect(code(() => readEntry(z, { ...e!, offset: z.length + 10 }, 1e6))).toBe('archive_inconsistent')
    expect(code(() => readEntry(z, { ...e!, compressedSize: z.length * 2 }, 1e6))).toBe(
      'archive_inconsistent',
    )
    const stored = zipSync({ 'a.png': [png(1), { level: 0 }] })
    const [s] = scanZip(stored)
    expect(code(() => readEntry(stored, { ...s!, size: 3 }, 1e6))).toBe('archive_inconsistent')
  })
})

describe('sniffing', () => {
  it('recognizes pictures', () => {
    expect(sniffImage(png(1))).toBe('png')
    expect(sniffImage(JPEG)).toBe('jpeg')
    expect(sniffImage(strToU8('GIF89a'))).toBe('gif')
    expect(sniffImage(strToU8('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp')
    expect(sniffImage(strToU8('\0\0\0\0ftypheic'))).toBe('heic')
    expect(sniffImage(strToU8('\0\0\0\0ftypavif'))).toBe('avif')
    expect(sniffImage(strToU8('\0\0\0\0ftypmp42'))).toBeNull()
    expect(sniffImage(strToU8('hello'))).toBeNull()
  })
  it('recognizes archives and executables', () => {
    expect(sniffForbidden(new Uint8Array([0x50, 0x4b, 3, 4]))).toBe('nested_archive')
    expect(sniffForbidden(new Uint8Array([0x1f, 0x8b, 8]))).toBe('nested_archive')
    expect(sniffForbidden(new Uint8Array([0x37, 0x7a, 0xbc, 0xaf]))).toBe('nested_archive')
    expect(sniffForbidden(strToU8('MZ\x90\0'))).toBe('unexpected_format')
    expect(sniffForbidden(new Uint8Array([0x7f, 0x45, 0x4c, 0x46]))).toBe('unexpected_format')
    expect(sniffForbidden(strToU8('#!/bin/sh'))).toBe('unexpected_format')
    expect(sniffForbidden(new Uint8Array([0xcf, 0xfa, 0xed, 0xfe]))).toBe('unexpected_format')
    expect(sniffForbidden(png(1))).toBeNull()
  })
})
