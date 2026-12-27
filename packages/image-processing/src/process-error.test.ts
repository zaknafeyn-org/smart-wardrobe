import { describe, expect, it, vi } from 'vitest'
import { make } from './pixels'

vi.mock('./encode', () => ({ LIMITS: {}, encodeVariants: () => Promise.reject(new Error('too_complex')) }))

describe('encoder failure', () => {
  it('surfaces as a recoverable ImageError', async () => {
    const { prepareFromPixels, NO_OPS, ImageError } = await import('./process')
    const err = await prepareFromPixels(make(2, 2), NO_OPS, 'a'.repeat(64)).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ImageError)
    expect((err as InstanceType<typeof ImageError>).code).toBe('too_complex')
  })
})
