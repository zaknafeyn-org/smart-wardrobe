import { describe, expect, it, vi } from 'vitest'
import { capacityLevel, setMemberRole, listMembers, createInvitation } from './admin'
import { DataError } from './errors'
import type { AppClient } from './client'

const g = (stored: number, max = 100, reserved = 0) => ({
  maxItems: 1000,
  maxBytes: max,
  storedItems: 1,
  storedBytes: stored,
  reservedItems: 0,
  reservedBytes: reserved,
})
describe('capacity levels', () => {
  it('warns from 80% and goes critical from 90%, counting reservations', () => {
    expect(capacityLevel(g(79))).toEqual({ percent: 79, level: 'ok' })
    expect(capacityLevel(g(80))).toEqual({ percent: 80, level: 'warn' })
    expect(capacityLevel(g(89))).toEqual({ percent: 89, level: 'warn' })
    expect(capacityLevel(g(85, 100, 5))).toEqual({ percent: 90, level: 'critical' })
  })
  it('uses the fuller of items and bytes and treats a zero ceiling as full', () => {
    expect(capacityLevel({ ...g(10), maxItems: 2, storedItems: 2 }).level).toBe('critical')
    expect(capacityLevel(g(0, 0)).level).toBe('critical')
  })
})

const client = (result: { data?: unknown; error?: { code?: string; message?: string } | null }) =>
  ({
    rpc: vi.fn().mockResolvedValue({ data: result.data ?? null, error: result.error ?? null }),
  }) as unknown as AppClient

describe('administration calls', () => {
  it('sends named arguments and returns the data', async () => {
    const c = client({ data: [] })
    expect(await listMembers(c)).toEqual([])
    await setMemberRole(c, 'u1', 'admin')
    expect(c.rpc).toHaveBeenLastCalledWith('admin_set_role', { p_user: 'u1', p_role: 'admin' })
  })
  it('maps server refusals to stable codes', async () => {
    await expect(
      setMemberRole(client({ error: { code: 'P0001', message: 'self_change' } }), 'u', 'user'),
    ).rejects.toMatchObject({ code: 'self_change' })
    await expect(
      setMemberRole(client({ error: { code: 'P0001', message: 'last_admin' } }), 'u', 'user'),
    ).rejects.toMatchObject({ code: 'last_admin' })
    await expect(createInvitation(client({ error: { code: '42501' } }), 'a@b.c')).rejects.toBeInstanceOf(
      DataError,
    )
    await expect(createInvitation(client({ error: { code: '22023' } }), 'x')).rejects.toMatchObject({
      code: 'invalid_input',
    })
  })
})
