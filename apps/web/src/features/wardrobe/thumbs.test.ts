import { describe, expect, it, vi } from 'vitest'
import { createImageCache, createLimiter } from './thumbs'

const blob = new Blob(['x'])
describe('createLimiter', () => {
  it('never exceeds the limit and runs everything', async () => {
    const run = createLimiter(2)
    let active = 0
    let peak = 0
    const task = async () => {
      active++
      peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, 5))
      active--
    }
    await Promise.all(Array.from({ length: 7 }, () => run(task)))
    expect(peak).toBe(2)
  })
  it('keeps going after a failure', async () => {
    const run = createLimiter(1)
    await expect(run(() => Promise.reject(new Error('x')))).rejects.toThrow('x')
    expect(await run(async () => 5)).toBe(5)
  })
})
describe('image cache', () => {
  it('downloads each key once, retries after a failure, and revokes on clear', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(blob)
      .mockRejectedValueOnce(new Error('net'))
      .mockResolvedValue(blob)
    const revoke = vi.fn()
    let n = 0
    const c = createImageCache(load, 2, () => `blob:${++n}`, revoke)
    expect(await Promise.all([c.url('a'), c.url('a')])).toEqual(['blob:1', 'blob:1'])
    expect(load).toHaveBeenCalledTimes(1)
    await expect(c.url('b')).rejects.toThrow('net')
    expect(c.size()).toBe(1)
    await expect(c.url('b')).resolves.toBe('blob:2')
    await c.clear()
    expect(revoke).toHaveBeenCalledTimes(2)
    expect(c.size()).toBe(0)
  })
})
