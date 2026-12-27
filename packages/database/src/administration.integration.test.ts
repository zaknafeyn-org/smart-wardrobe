import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAppClient, setMemberRole } from './index'

// Runs against the LOCAL stack only (scripts/local-env.mjs). Synthetic example.test identities.
const url = process.env.VITE_SUPABASE_URL!
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL })
const PASSWORD = 'local-test-password-1'
const fresh = (tag: string) => `${tag}-${randomUUID().slice(0, 8)}@example.test`

async function admin(tag: string) {
  const email = fresh(tag)
  await db.query("insert into public.allowlist (email_normalized, initial_role) values ($1, 'admin')", [
    email,
  ])
  const client = createAppClient(url, key)
  const { data, error } = await client.auth.signUp({ email, password: PASSWORD })
  expect(error).toBeNull()
  expect((await client.rpc('activate')).error).toBeNull()
  return { client, id: data.user!.id }
}

beforeAll(async () => {
  await db.connect()
})
afterAll(async () => {
  await db.end()
})

describe('two administrators acting at the same moment', () => {
  it('cannot demote each other: exactly one change wins and one of them stays an admin', async () => {
    const a = await admin('race-a')
    const b = await admin('race-b')
    for (let round = 0; round < 6; round++) {
      await db.query("update public.memberships set role = 'admin' where user_id = any($1)", [[a.id, b.id]])
      const results = await Promise.allSettled([
        setMemberRole(a.client, b.id, 'user'),
        setMemberRole(b.client, a.id, 'user'),
      ])
      const won = results.filter((r) => r.status === 'fulfilled').length
      expect(won, `round ${round}`).toBe(1)
      const lost = results.find((r) => r.status === 'rejected') as PromiseRejectedResult
      expect(lost.reason).toMatchObject({ code: 'forbidden' }) // the loser was no longer an admin once the lock was theirs
      const roles = (
        await db.query('select role from public.memberships where user_id = any($1)', [[a.id, b.id]])
      ).rows.map((r) => r.role as string)
      expect(roles.filter((r) => r === 'admin')).toHaveLength(1)
    }
  })

  it('cannot suspend each other either', async () => {
    const a = await admin('susp-a')
    const b = await admin('susp-b')
    await db.query(
      "update public.memberships set role = 'admin', status = 'active' where user_id = any($1)",
      [[a.id, b.id]],
    )
    const call = (c: typeof a.client, id: string) =>
      c.rpc('admin_set_status', { p_user: id, p_status: 'suspended' })
    const results = await Promise.all([call(a.client, b.id), call(b.client, a.id)])
    expect(results.filter((r) => r.error === null)).toHaveLength(1)
    const active = (
      await db.query(
        "select count(*)::int n from public.memberships where user_id = any($1) and status = 'active'",
        [[a.id, b.id]],
      )
    ).rows[0].n
    expect(active).toBe(1)
  })
})
