import { describe, expect, it } from 'vitest'
import { hex, MODEL, toMask, toTensorData } from './model'

describe('model helpers', () => {
  it('pins a sha-256 and a same-origin path', () => {
    expect(MODEL.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(MODEL.url.startsWith('/')).toBe(true)
    expect(MODEL.url.startsWith('//')).toBe(false)
  })
  it('lays the input out channels first and normalises by the maximum', () => {
    const size = 2
    const rgb = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255])
    const t = toTensorData(rgb, size)
    expect(t).toHaveLength(12)
    expect(t[0]).toBeCloseTo((1 - MODEL.mean[0]) / MODEL.std[0], 5) // pixel 0, red channel
    expect(t[4 + 1]).toBeCloseTo((1 - MODEL.mean[1]) / MODEL.std[1], 5) // pixel 1, green channel plane
    expect(t[8 + 2]).toBeCloseTo((1 - MODEL.mean[2]) / MODEL.std[2], 5) // pixel 2, blue channel plane
  })
  it('rescales an arbitrary output range to 0..255', () => {
    const m = toMask(new Float32Array([-3, 0, 5, 1]))
    expect(m[0]).toBe(0)
    expect(m[2]).toBe(255)
    expect(toMask(new Float32Array([7, 7]))).toEqual(new Uint8Array([0, 0])) // flat output: no division by zero
  })
  it('hex-encodes bytes', () => expect(hex(new Uint8Array([0, 15, 255]).buffer)).toBe('000fff'))
})
