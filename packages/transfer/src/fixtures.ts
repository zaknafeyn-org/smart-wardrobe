import { zipSync, strToU8 } from 'fflate'

/** 1x1 PNG and JPEG headers are enough for sniffing; decoding is the browser's job. */
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
export const png = (n: number) => new Uint8Array([...PNG, n])
export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9])

export const zip = (files: Record<string, Uint8Array | string>): Uint8Array =>
  zipSync(
    Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])),
  )

/** Patches the central-directory header of the entry named `name`. */
export function patchCentral(
  zipBytes: Uint8Array,
  name: string,
  f: (d: DataView, at: number) => void,
): Uint8Array {
  const out = zipBytes.slice()
  const d = new DataView(out.buffer)
  for (let i = 0; i < out.length - 46; i++) {
    if (d.getUint32(i, true) === 0x02014b50) {
      const len = d.getUint16(i + 28, true)
      const n = new TextDecoder().decode(out.subarray(i + 46, i + 46 + len))
      if (n === name) f(d, i)
    }
  }
  return out
}
