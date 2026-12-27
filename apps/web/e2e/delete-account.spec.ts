import { createClient } from '@supabase/supabase-js'
import { expect, test } from '@playwright/test'
import { newMember, openWithItems, PASSWORD, signIn, userId, withDb } from './helpers'

const FN = () => `${process.env.VITE_SUPABASE_URL}/functions/v1/delete-account`
const service = () => createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const objectsOf = async (uid: string) => {
  const b = service().storage.from('wardrobe')
  const { data: folders } = await b.list(uid)
  let n = 0
  for (const f of folders ?? []) n += ((await b.list(`${uid}/${f.name}`)).data ?? []).length
  return n
}

test('an account is deleted for good: objects, records, identity and re-admission', async ({ browser }) => {
  test.setTimeout(120_000)
  const me = await newMember('del-me')
  const other = await newMember('del-other')
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await openWithItems(page, me, 3)
  const uid = await userId(me.email)
  await openWithItems(await (await browser.newContext()).newPage(), other, 1)
  const otherId = await userId(other.email)
  expect(await objectsOf(uid)).toBeGreaterThan(0)

  await page.goto('/profile')
  await page.getByTestId('delete-link').click()
  await expect(page.getByTestId('delete-form')).toBeVisible() // signed in a moment ago: no new sign-in needed
  const go = page.getByTestId('delete-go')
  await expect(go).toBeDisabled()
  await page.getByTestId('delete-email').fill('someone-else@example.test')
  await page.getByTestId('delete-sure').check()
  await expect(go).toBeDisabled() // the typed email must match
  await page.getByTestId('delete-email').fill(me.email.toUpperCase())
  await expect(go).toBeEnabled()
  await go.click()
  await expect(page.getByTestId('goodbye')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('navigation')).toHaveCount(0) // no tab bar, no account calls

  expect(
    await withDb(
      async (db) => (await db.query('select count(*)::int n from auth.users where id = $1', [uid])).rows[0].n,
    ),
  ).toBe(0)
  expect(
    await withDb(
      async (db) =>
        (await db.query('select count(*)::int n from public.memberships where user_id = $1', [uid])).rows[0]
          .n,
    ),
  ).toBe(0)
  expect(
    await withDb(
      async (db) =>
        (await db.query('select count(*)::int n from public.clothing_items where owner = $1', [uid])).rows[0]
          .n,
    ),
  ).toBe(0)
  expect(
    await withDb(
      async (db) =>
        (
          await db.query('select count(*)::int n from public.allowlist where email_normalized = $1', [
            me.email,
          ])
        ).rows[0].n,
    ),
  ).toBe(0)
  expect(await objectsOf(uid)).toBe(0)
  expect(
    await withDb(
      async (db) =>
        (
          await db.query(
            "select count(*)::int n from public.audit_events where target = $1 and action in ('account.deletion_started', 'account.deleted')",
            [uid],
          )
        ).rows[0].n,
    ),
  ).toBe(2)

  // signing in again does not bring the account back
  const again = await createClient(
    process.env.VITE_SUPABASE_URL!,
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY!,
  ).auth.signInWithPassword({ email: me.email, password: PASSWORD })
  expect(again.error).not.toBeNull()
  // another member is untouched
  expect(
    await withDb(
      async (db) =>
        (await db.query('select count(*)::int n from public.clothing_items where owner = $1', [otherId]))
          .rows[0].n,
    ),
  ).toBe(1)
  expect(await objectsOf(otherId)).toBeGreaterThan(0)
  await ctx.close()
})

test('an old sign-in is refused by the server and the screen asks for a new one', async ({
  browser,
  request,
}) => {
  test.setTimeout(90_000)
  const me = await newMember('del-stale')
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await signIn(page, me)
  await page.getByRole('navigation').waitFor()
  const uid = await userId(me.email)

  // a token whose sign-in is an hour old: the Auth server derives `amr` from its own table
  const c = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_PUBLISHABLE_KEY!)
  await c.auth.signInWithPassword({ email: me.email, password: PASSWORD })
  await withDb((db) =>
    db.query(
      "update auth.mfa_amr_claims set created_at = now() - interval '1 hour', updated_at = now() - interval '1 hour' where session_id in (select id from auth.sessions where user_id = $1)",
      [uid],
    ),
  )
  const old = (await c.auth.refreshSession()).data.session!.access_token
  const r = await request.post(FN(), {
    headers: { Authorization: `Bearer ${old}` },
    data: { confirm: me.email },
  })
  expect([r.status(), (await r.json()).error]).toEqual([401, 'reauth_required'])
  expect(
    await withDb(
      async (db) =>
        (await db.query('select status from public.memberships where user_id = $1', [uid])).rows[0].status,
    ),
  ).toBe('active') // nothing changed

  // a wrong email and a missing token are refused too
  const fresh = (await c.auth.signInWithPassword({ email: me.email, password: PASSWORD })).data.session!
    .access_token
  const wrong = await request.post(FN(), {
    headers: { Authorization: `Bearer ${fresh}` },
    data: { confirm: 'nobody@example.test' },
  })
  expect([wrong.status(), (await wrong.json()).error]).toEqual([422, 'confirm_mismatch'])
  expect((await request.post(FN(), { data: { confirm: me.email } })).status()).toBe(401)
  expect(
    await withDb(
      async (db) =>
        (await db.query('select status from public.memberships where user_id = $1', [uid])).rows[0].status,
    ),
  ).toBe('active')

  // in the browser, ten minutes later the screen no longer trusts the sign-in and asks again
  await page.clock.install()
  await page.goto('/profile/delete')
  await expect(page.getByTestId('delete-form')).toBeVisible()
  await page.clock.fastForward('10:00')
  await page.reload()
  await page.clock.install({ time: new Date(Date.now() + 10 * 60_000) })
  await page.goto('/profile/delete')
  await expect(page.getByTestId('delete-reauth')).toBeVisible()
  await expect(page.getByTestId('delete-form')).toHaveCount(0)
  await ctx.close()
})

test('a deletion interrupted after access was revoked is finished by the scheduled cleanup', async ({
  browser,
  request,
}) => {
  test.setTimeout(90_000)
  const me = await newMember('del-resume')
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await openWithItems(page, me, 2)
  const uid = await userId(me.email)
  expect(await objectsOf(uid)).toBeGreaterThan(0)

  // the first step ran (status deleting, sessions gone) and nothing else: the person is signed out and cannot retry
  await withDb((db) => db.query('select public.begin_account_deletion($1)', [uid]))
  expect(
    await withDb(
      async (db) =>
        (await db.query('select status from public.memberships where user_id = $1', [uid])).rows[0].status,
    ),
  ).toBe('deleting')
  await page.reload()
  await expect(page.getByText('Access paused')).toBeVisible({ timeout: 20_000 })
  expect(await page.getByText(/Item 001/).count()).toBe(0) // nothing private is served meanwhile

  const noKey = await request.post(`${process.env.VITE_SUPABASE_URL}/functions/v1/cleanup-reservations`)
  expect(noKey.status()).toBe(403) // only the service credential may run it
  const run = await request.post(`${process.env.VITE_SUPABASE_URL}/functions/v1/cleanup-reservations`, {
    headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
  })
  expect((await run.json()).deleting.resumed).toBeGreaterThanOrEqual(1)
  expect(
    await withDb(
      async (db) => (await db.query('select count(*)::int n from auth.users where id = $1', [uid])).rows[0].n,
    ),
  ).toBe(0)
  expect(
    await withDb(
      async (db) =>
        (await db.query('select count(*)::int n from public.memberships where user_id = $1', [uid])).rows[0]
          .n,
    ),
  ).toBe(0)
  expect(await objectsOf(uid)).toBe(0)

  // running it again is harmless
  const again = await request.post(`${process.env.VITE_SUPABASE_URL}/functions/v1/cleanup-reservations`, {
    headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
  })
  expect(again.status()).toBe(200)
  await ctx.close()
})
