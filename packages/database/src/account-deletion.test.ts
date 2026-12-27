import { describe, expect, it, vi, afterEach } from 'vitest'
import {
  erase,
  handleDelete,
  type AccountDeps,
  type Caller,
} from '../../../supabase/functions/_shared/account'
import { deleteAccount, isFresh, lastSignInAt } from './account-deletion'
import type { AppClient } from './client'

const NOW = 1_800_000_000
const caller = (over: Partial<Caller> = {}): Caller => ({
  id: 'u1',
  email: 'Me@Example.test',
  signedInAt: [NOW - 10],
  ...over,
})
const make = (over: Partial<AccountDeps> = {}) => {
  const log: string[] = []
  let keys = ['u1/a/main.webp', 'u1/a/thumb.webp']
  const d: AccountDeps = {
    now: () => NOW,
    caller: async () => caller(),
    begin: async (u) => (log.push(`begin ${u}`), 'started'),
    list: async () => [...keys],
    remove: async (k) => {
      log.push(`remove ${k.length}`)
      keys = keys.filter((x) => !k.includes(x))
    },
    finish: async () => void log.push('finish'),
    deleteUser: async () => void log.push('deleteUser'),
    ...over,
  }
  return { d, log }
}
const req = (body: unknown, token: string | null = 'tok', method = 'POST') =>
  new Request('http://x/functions/v1/delete-account', {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  })

describe('the delete-account handler', () => {
  it('erases in order: begin, objects, books, identity', async () => {
    const { d, log } = make()
    const r = await handleDelete(req({ confirm: 'me@example.test' }), d)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ state: 'deleted' })
    expect(log).toEqual(['begin u1', 'remove 2', 'finish', 'deleteUser'])
    expect(r.headers.get('cache-control')).toBe('no-store')
  })
  it('refuses a sign-in older than five minutes and changes nothing', async () => {
    const { d, log } = make({ caller: async () => caller({ signedInAt: [NOW - 301] }) })
    const r = await handleDelete(req({ confirm: 'me@example.test' }), d)
    expect([r.status, (await r.json()).error]).toEqual([401, 'reauth_required'])
    expect(log).toEqual([])
  })
  it('uses the newest of several sign-ins', async () => {
    const { d } = make({ caller: async () => caller({ signedInAt: [NOW - 9000, NOW - 5] }) })
    expect((await handleDelete(req({ confirm: 'me@example.test' }), d)).status).toBe(200)
  })
  it('refuses a missing token, a bad token and a wrong or missing email', async () => {
    const { d, log } = make()
    expect((await handleDelete(req({ confirm: 'x' }, null), d)).status).toBe(401)
    expect(
      (await handleDelete(req({ confirm: 'me@example.test' }), make({ caller: async () => null }).d)).status,
    ).toBe(401)
    const wrong = await handleDelete(req({ confirm: 'other@example.test' }), d)
    expect([wrong.status, (await wrong.json()).error]).toEqual([422, 'confirm_mismatch'])
    expect((await handleDelete(req({}), d)).status).toBe(422)
    expect(
      (
        await handleDelete(
          new Request('http://x', {
            method: 'POST',
            headers: { authorization: 'Bearer t' },
            body: 'not json',
          }),
          d,
        )
      ).status,
    ).toBe(400)
    expect((await handleDelete(req({}, 'tok', 'GET'), d)).status).toBe(405)
    expect(log).toEqual([])
  })
  it('reports the sole admin and a refused membership without touching storage', async () => {
    const sole = make({ begin: async () => Promise.reject(new Error('sole_admin')) })
    const r = await handleDelete(req({ confirm: 'me@example.test' }), sole.d)
    expect([r.status, (await r.json()).error]).toEqual([409, 'sole_admin'])
    const susp = make({ begin: async () => Promise.reject(new Error('not_active')) })
    expect((await handleDelete(req({ confirm: 'me@example.test' }), susp.d)).status).toBe(403)
    expect(sole.log).toEqual([])
  })
  it('answers pending when a step fails after access was revoked, never "deleted"', async () => {
    const { d, log } = make({ remove: async () => Promise.reject(new Error('storage down')) })
    const r = await handleDelete(req({ confirm: 'me@example.test' }), d)
    expect([r.status, (await r.json()).state]).toEqual([202, 'pending'])
    expect(log).toEqual(['begin u1'])
  })
})

describe('erase', () => {
  it('does not correct the books or delete the identity while objects remain', async () => {
    const log: string[] = []
    await expect(
      erase('u1', {
        begin: async () => 'started',
        list: async () => ['u1/stuck.webp'],
        remove: async () => undefined,
        finish: async () => void log.push('finish'),
        deleteUser: async () => void log.push('deleteUser'),
      }),
    ).rejects.toThrow('storage_not_empty')
    expect(log).toEqual([])
  })
  it('resumes from any point: a second run over an empty folder only finishes and deletes', async () => {
    const { d, log } = make({ list: async () => [] })
    await erase('u1', d)
    await erase('u1', d)
    expect(log).toEqual(['finish', 'deleteUser', 'finish', 'deleteUser'])
  })
})

const token = (amr: unknown) => `h.${btoa(JSON.stringify({ amr })).replace(/=+$/, '')}.s`
describe('the browser side', () => {
  it('reads the newest sign-in from the token and treats anything unreadable as never', () => {
    expect(
      lastSignInAt(
        token([
          { method: 'password', timestamp: 100 },
          { method: 'oauth', timestamp: 250 },
        ]),
      ),
    ).toBe(250)
    expect(lastSignInAt('garbage')).toBe(0)
    expect(lastSignInAt(null)).toBe(0)
    expect(lastSignInAt(token(undefined))).toBe(0)
  })
  it('asks for a new sign-in before the server limit is reached', () => {
    expect(isFresh(NOW - 100, NOW)).toBe(true)
    expect(isFresh(NOW - 280, NOW)).toBe(false)
    expect(isFresh(0, NOW)).toBe(false)
  })
  afterEach(() => vi.unstubAllGlobals())
  it('sends the token and the typed email, and maps the answers', async () => {
    const client = {
      auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) },
    } as unknown as AppClient
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"state":"deleted"}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"state":"pending"}', { status: 202 }))
      .mockResolvedValueOnce(new Response('{"error":"sole_admin"}', { status: 409 }))
      .mockResolvedValueOnce(new Response('oops', { status: 500 }))
    vi.stubGlobal('fetch', f)
    expect(await deleteAccount(client, 'http://api', 'me@example.test')).toEqual({ state: 'deleted' })
    expect(f.mock.calls[0]![0]).toBe('http://api/functions/v1/delete-account')
    expect((f.mock.calls[0]![1] as RequestInit).body).toBe('{"confirm":"me@example.test"}')
    expect(await deleteAccount(client, 'http://api', 'x')).toEqual({ state: 'pending' })
    expect(await deleteAccount(client, 'http://api', 'x')).toEqual({ state: 'refused', reason: 'sole_admin' })
    expect(await deleteAccount(client, 'http://api', 'x')).toEqual({ state: 'refused', reason: 'failed' })
  })
})
