import { describe, expect, it, vi } from 'vitest'
import { AccountError, activate, getAccount, updateNames, updateSettings } from './account'
import type { AppClient } from './client'

type Res = { data: unknown; error: unknown }
const chain = (res: Res) => {
  const c: Record<string, unknown> = {}
  for (const k of ['select', 'update', 'eq']) c[k] = () => c
  c.maybeSingle = () => Promise.resolve(res)
  c.single = () => Promise.resolve(res)
  c.then = (f: (r: Res) => unknown) => Promise.resolve(res).then(f)
  return c
}
const client = (tables: Record<string, Res>, rpc?: Res) =>
  ({
    from: (t: string) => chain(tables[t] ?? { data: null, error: null }),
    rpc: vi.fn().mockResolvedValue(rpc),
  }) as unknown as AppClient

describe('activate', () => {
  it('returns the activation and passes the token', async () => {
    const c = client({}, { data: { status: 'active', role: 'user', created: true }, error: null })
    expect(await activate(c, 'tok')).toEqual({ status: 'active', role: 'user', created: true })
    expect(c.rpc).toHaveBeenCalledWith('activate', { invitation_token: 'tok' })
  })
  it('calls without a token when none is given', async () => {
    const c = client({}, { data: { status: 'active', role: 'admin', created: false }, error: null })
    await activate(c)
    expect(c.rpc).toHaveBeenCalledWith('activate', {})
  })
  it('maps 42501 to admission_denied and others to request_failed', async () => {
    await expect(activate(client({}, { data: null, error: { code: '42501' } }))).rejects.toMatchObject({
      code: 'admission_denied',
    })
    await expect(activate(client({}, { data: null, error: { code: 'XX000' } }))).rejects.toMatchObject({
      code: 'request_failed',
    })
  })
})

describe('getAccount', () => {
  it('returns null before activation', async () => {
    expect(await getAccount(client({ memberships: { data: null, error: null } }))).toBeNull()
  })
  it('assembles membership, profile and settings', async () => {
    const a = await getAccount(
      client({
        memberships: { data: { role: 'user', status: 'active' }, error: null },
        profiles: {
          data: { email_normalized: 'a@example.test', first_name: 'A', last_name: null },
          error: null,
        },
        user_settings: { data: { theme: 'dark' }, error: null },
      }),
    )
    expect(a?.profile).toEqual({ email: 'a@example.test', firstName: 'A', lastName: null })
    expect(a?.settings).toMatchObject({ theme: 'dark' })
  })
  it('handles a suspended member with no readable profile', async () => {
    const a = await getAccount(
      client({ memberships: { data: { role: 'user', status: 'suspended' }, error: null } }),
    )
    expect(a).toMatchObject({ membership: { status: 'suspended' }, profile: null, settings: null })
  })
  it('throws a stable error on failures', async () => {
    await expect(
      getAccount(client({ memberships: { data: null, error: { code: 'x' } } })),
    ).rejects.toBeInstanceOf(AccountError)
    await expect(
      getAccount(
        client({
          memberships: { data: { role: 'user', status: 'active' }, error: null },
          profiles: { data: null, error: { code: 'x' } },
        }),
      ),
    ).rejects.toBeInstanceOf(AccountError)
  })
})

describe('updates', () => {
  it('updateSettings returns the row and wraps errors', async () => {
    expect(
      await updateSettings(client({ user_settings: { data: { theme: 'light' }, error: null } }), 'u', {
        theme: 'light',
      }),
    ).toMatchObject({ theme: 'light' })
    await expect(
      updateSettings(client({ user_settings: { data: null, error: { code: 'x' } } }), 'u', {}),
    ).rejects.toBeInstanceOf(AccountError)
  })
  it('updateNames trims and wraps errors', async () => {
    await expect(
      updateNames(client({ profiles: { data: null, error: null } }), 'u', { firstName: ' A ', lastName: '' }),
    ).resolves.toBeUndefined()
    await expect(
      updateNames(client({ profiles: { data: null, error: { code: 'x' } } }), 'u', {
        firstName: 'A',
        lastName: 'B',
      }),
    ).rejects.toBeInstanceOf(AccountError)
  })
})
