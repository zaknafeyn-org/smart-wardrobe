import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAppClient } from './index'

// Runs against the LOCAL stack only (scripts/local-env.mjs). Uses synthetic example.test identities.
const url = process.env.VITE_SUPABASE_URL!
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL })
const PASSWORD = 'local-test-password-1'
const fresh = (tag: string) => `${tag}-${randomUUID().slice(0, 8)}@example.test`

async function signUp(email: string) {
  const client = createAppClient(url, key)
  const { data, error } = await client.auth.signUp({ email, password: PASSWORD })
  return { client, data, error }
}
const count = async (sql: string, args: unknown[]) => Number((await db.query(sql, args)).rows[0].c)

beforeAll(async () => {
  await db.connect()
})
afterAll(async () => {
  await db.end()
})

describe('admission over real Auth + REST', () => {
  it('rejects sign-up for an unlisted email at the Auth hook', async () => {
    const email = fresh('unlisted')
    const { error, data } = await signUp(email)
    expect(error?.message ?? '').toMatch(/admission_denied/)
    expect(data.session).toBeNull()
    expect(await count('select count(*) c from auth.users where email = $1', [email])).toBe(0)
  })

  it('admits an allowlisted email, activates once, and denies self-promotion', async () => {
    const email = fresh('listed')
    await db.query('insert into public.allowlist (email_normalized) values ($1)', [email])
    const { client, error, data } = await signUp(email)
    expect(error).toBeNull()
    expect(data.session).not.toBeNull()

    // Before activation the identity is pending: it reads nothing.
    expect((await client.from('profiles').select('*')).data).toEqual([])

    const first = await client.rpc('activate')
    expect(first.error).toBeNull()
    expect(first.data).toMatchObject({ role: 'user', created: true })

    const promote = await client.from('memberships').update({ role: 'admin' }).eq('user_id', data.user!.id)
    expect(promote.error?.code).toBe('42501')
    const role = await db.query('select role from public.memberships where user_id = $1', [data.user!.id])
    expect(role.rows[0].role).toBe('user')

    const inv = await client.rpc('create_invitation', { invitee_email: fresh('x') })
    expect(inv.error?.code).toBe('42501')
  })

  it('a session sees only its own rows', async () => {
    const [a, b] = [fresh('peer-a'), fresh('peer-b')]
    await db.query('insert into public.allowlist (email_normalized) values ($1), ($2)', [a, b])
    const sa = await signUp(a)
    const sb = await signUp(b)
    await sa.client.rpc('activate')
    await sb.client.rpc('activate')
    const seen = await sa.client.from('profiles').select('email_normalized')
    expect(seen.data).toEqual([{ email_normalized: a }])
    const touch = await sa.client
      .from('user_settings')
      .update({ theme: 'dark' })
      .eq('user_id', sb.data.user!.id)
      .select()
    expect(touch.data).toEqual([])
  })
})

describe('invitation redemption', () => {
  it('two concurrent redemptions activate exactly one membership', async () => {
    // The seeded operator is allowlisted as admin.
    const operatorEmail = 'operator@example.test'
    const op = createAppClient(url, key)
    let signed = await op.auth.signInWithPassword({ email: operatorEmail, password: PASSWORD })
    if (signed.error) {
      const up = await op.auth.signUp({ email: operatorEmail, password: PASSWORD })
      expect(up.error).toBeNull()
    }
    expect((await op.rpc('activate')).error).toBeNull()
    signed = await op.auth.signInWithPassword({ email: operatorEmail, password: PASSWORD })
    expect(signed.error).toBeNull()

    const email = fresh('invited')
    const created = await op.rpc('create_invitation', { invitee_email: email })
    expect(created.error).toBeNull()
    const token = created.data as string

    const invitee = await signUp(email) // admitted by the hook because an open invitation exists
    expect(invitee.error).toBeNull()
    const id = invitee.data.user!.id

    // Same session replayed in parallel, plus a second client holding the same session.
    const twin = createAppClient(url, key)
    await twin.auth.setSession({
      access_token: invitee.data.session!.access_token,
      refresh_token: invitee.data.session!.refresh_token,
    })
    const results = await Promise.all(
      [invitee.client, twin, invitee.client, twin, invitee.client, twin].map((c) =>
        c.rpc('activate', { invitation_token: token }),
      ),
    )
    expect(results.every((r) => r.error === null)).toBe(true)
    expect(results.filter((r) => (r.data as { created: boolean }).created)).toHaveLength(1)

    for (const t of ['memberships', 'profiles', 'user_settings', 'user_quotas', 'usage']) {
      expect(await count(`select count(*) c from public.${t} where user_id = $1`, [id]), t).toBe(1)
    }
    expect(await count('select count(*) c from public.invitations where consumed_by = $1', [id])).toBe(1)
    expect(
      await count(
        "select count(*) c from public.audit_events where action = 'membership.activated' and target = $1",
        [id],
      ),
    ).toBe(1)
  })

  it('deterministic race: a held-open first transaction blocks the second, which then replays', async () => {
    const op = createAppClient(url, key)
    await op.auth.signInWithPassword({ email: 'operator@example.test', password: PASSWORD })
    const email = fresh('race')
    const token = (await op.rpc('create_invitation', { invitee_email: email })).data as string
    const { data } = await signUp(email)
    const id = data.user!.id

    const open = async () => {
      const c = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL })
      await c.connect()
      await c.query('begin')
      await c.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: id, role: 'authenticated' }),
      ])
      await c.query('set local role authenticated')
      return c
    }
    const a = await open()
    const b = await open()
    const first = await a.query('select public.activate($1) r', [token]) // holds locks, uncommitted
    expect(first.rows[0].r.created).toBe(true)

    const second = b.query('select public.activate($1) r', [token]) // must block behind A
    let settled = false
    void second.then(
      () => (settled = true),
      () => (settled = true),
    )
    await new Promise((r) => setTimeout(r, 500))
    expect(settled, 'second activation must wait for the first transaction').toBe(false)

    await a.query('commit')
    const r2 = await second
    expect(r2.rows[0].r.created).toBe(false)
    await b.query('commit')
    await a.end()
    await b.end()
    expect(await count('select count(*) c from public.memberships where user_id = $1', [id])).toBe(1)
    expect(await count('select count(*) c from public.invitations where consumed_by = $1', [id])).toBe(1)
  })

  it('a different identity racing for the same token gets nothing', async () => {
    const op = createAppClient(url, key)
    await op.auth.signInWithPassword({ email: 'operator@example.test', password: PASSWORD })
    const email = fresh('target')
    const token = (await op.rpc('create_invitation', { invitee_email: email })).data as string
    const thief = fresh('thief')
    await db.query('insert into public.allowlist (email_normalized, initial_role) values ($1, $2)', [
      thief,
      'user',
    ])
    // Allowlist would admit the thief by itself, so delete it again: the point is token misuse.
    const t = await signUp(thief)
    await db.query('delete from public.allowlist where email_normalized = $1', [thief])
    const attempt = await t.client.rpc('activate', { invitation_token: token })
    expect(attempt.error?.code).toBe('42501')
    expect(
      await count('select count(*) c from public.memberships where user_id = $1', [t.data.user!.id]),
    ).toBe(0)
    expect(
      await count(
        'select count(*) c from public.invitations where email_normalized = $1 and consumed_at is null',
        [email],
      ),
    ).toBe(1)
  })
})

describe('suspension', () => {
  it('ends the session and fails private reads on the next request', async () => {
    const email = fresh('suspend')
    await db.query('insert into public.allowlist (email_normalized) values ($1)', [email])
    const s = await signUp(email)
    await s.client.rpc('activate')
    expect(((await s.client.from('profiles').select('*')).data ?? []).length).toBe(1)

    await db.query("update public.memberships set status = 'suspended' where user_id = $1", [s.data.user!.id])

    // The access token is still a valid JWT until it expires, but RLS fails closed.
    expect((await s.client.from('profiles').select('*')).data).toEqual([])
    // The refresh token is gone, so the session cannot be renewed.
    const refreshed = await s.client.auth.refreshSession()
    expect(refreshed.error).not.toBeNull()
  })
})
