import { describe, expect, it, vi } from 'vitest'
import { onSessionReset, resetSession } from './session'

describe('session reset registry', () => {
  it('runs every registered reset and stops after unsubscribe', () => {
    const a = vi.fn()
    const b = vi.fn()
    const offA = onSessionReset(a)
    onSessionReset(b)
    resetSession()
    offA()
    resetSession()
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(2)
  })
})
