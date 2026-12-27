import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import pg from 'pg'
import type { Page } from '@playwright/test'

export const PASSWORD = 'local-test-password-1'

/** Synthetic identity: allowlist row + Auth user, created against the LOCAL stack only. */
export async function newMember(tag: string, opts: { keepAllowlist?: boolean } = {}) {
  const email = `${tag}-${randomUUID().slice(0, 8)}@example.test`
  const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL })
  await db.connect()
  try {
    await db.query('insert into public.allowlist (email_normalized) values ($1)', [email])
    const { error } = await createClient(
      process.env.VITE_SUPABASE_URL!,
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY!,
    ).auth.signUp({ email, password: PASSWORD })
    if (error) throw error
    if (opts.keepAllowlist === false)
      await db.query('delete from public.allowlist where email_normalized = $1', [email])
  } finally {
    await db.end()
  }
  return { email, password: PASSWORD }
}

export async function signIn(page: Page, who: { email: string; password: string }) {
  await page.goto('/')
  await page.getByLabel(/test email/i).fill(who.email)
  await page.getByLabel(/test password/i).fill(who.password)
  await page.getByRole('button', { name: /test sign in/i }).click()
}

/** Direct DB access for fixtures the app cannot create yet (garments arrive in phase 5/6). Local stack only. */
export async function withDb<T>(f: (db: pg.Client) => Promise<T>): Promise<T> {
  const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL })
  await db.connect()
  try {
    return await f(db)
  } finally {
    await db.end()
  }
}
export const userId = (email: string) =>
  withDb(
    async (db) =>
      (await db.query('select id from auth.users where email = $1', [email])).rows[0].id as string,
  )
