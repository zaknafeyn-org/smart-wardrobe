import { expect, test } from '@playwright/test'
import { newMember, openWithItems, signIn, userId, withDb } from './helpers'

const makeAdmin = async (email: string) =>
  withDb((db) =>
    db.query(
      "update public.memberships set role = 'admin' where user_id = (select id from auth.users where email = $1)",
      [email],
    ),
  )

async function adminPage(browser: import('@playwright/test').Browser, tag: string) {
  const who = await newMember(tag)
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await signIn(page, who)
  await page.getByRole('navigation').waitFor()
  await makeAdmin(who.email)
  await page.goto('/profile')
  await page.getByTestId('admin-link').click()
  await expect(page.getByTestId('admin-members')).toBeVisible()
  return { who, ctx, page }
}

test('an admin changes a limit and suspends a member without ever seeing their wardrobe; the member loses access on the next request', async ({
  browser,
}) => {
  test.setTimeout(180_000)
  const secret = 'Zebra-print trench'
  const member = await newMember('adm-m')
  const mctx = await browser.newContext()
  const mpage = await mctx.newPage()
  await openWithItems(mpage, member, 3, {
    name: () => secret,
    beforeReload: (owner) =>
      withDb(
        async (db) =>
          void (await db.query(
            "update public.user_settings set card_mode = 'image_name' where user_id = $1",
            [owner],
          )),
      ),
  })
  await mpage.goto('/clothes')
  await expect(mpage.getByText(secret).first()).toBeVisible()
  const token = await mpage.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith('-auth-token'))!
    return JSON.parse(localStorage.getItem(k)!).access_token as string
  })

  const { ctx: actx, page: admin } = await adminPage(browser, 'adm-a')
  const row = admin.locator('[data-testid="member"]', { hasText: member.email })
  await expect(row).toBeVisible()
  await expect(row.getByTestId('member-usage')).toContainText(/3\/\d+ garments/)

  // limit change through the screen
  await row.getByTestId('member-limits').click()
  await admin.getByTestId('member-form-items').fill('2')
  await admin.getByTestId('member-form-save').click()
  await expect(row.getByTestId('member-usage')).toContainText('3/2 garments')
  expect(
    await withDb(
      async (db) =>
        (
          await db.query('select max_items from public.user_quotas where user_id = $1', [
            await userId(member.email),
          ])
        ).rows[0].max_items,
    ),
  ).toBe(2)

  // the page of an administrator contains no trace of the wardrobe, and the server returns none of it either
  await expect(admin.locator('body')).not.toContainText(secret)
  const memberId = await userId(member.email)
  const reads = await admin.evaluate(
    async ([url, key, id]) => {
      const k = Object.keys(localStorage).find((x) => x.endsWith('-auth-token'))!
      const bearer = JSON.parse(localStorage.getItem(k)!).access_token as string
      const get = async (path: string) =>
        (await (
          await fetch(`${url}/rest/v1/${path}`, {
            headers: { apikey: key!, Authorization: `Bearer ${bearer}` },
          })
        ).json()) as unknown[]
      return {
        items: (await get(`clothing_items?select=id&owner=eq.${id}`)).length,
        assets: (await get(`image_assets?select=id&owner=eq.${id}`)).length,
        outfits: (await get(`outfits?select=id&owner=eq.${id}`)).length,
      }
    },
    [process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_PUBLISHABLE_KEY, memberId],
  )
  expect(reads).toEqual({ items: 0, assets: 0, outfits: 0 })

  // suspension asks first, then the member's very next request is refused
  await row.getByTestId('member-suspend').click()
  await expect(row.getByTestId('member-confirm')).toBeVisible()
  await row.getByTestId('member-suspend-yes').click()
  await expect(row).toHaveAttribute('data-status', 'suspended')
  const afterToken = await mpage.request.get(
    `${process.env.VITE_SUPABASE_URL}/rest/v1/clothing_items?select=id`,
    {
      headers: { apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY!, Authorization: `Bearer ${token}` },
    },
  )
  expect(await afterToken.json()).toEqual([]) // the old access token is still unexpired, and still gets nothing
  await mpage.reload()
  await expect(mpage.getByText(secret)).toHaveCount(0)
  await expect(mpage.getByText('Access paused').or(mpage.getByLabel(/test email/i))).toBeVisible({
    timeout: 20_000,
  }) // refused: paused notice or signed out

  // reactivation restores access
  await row.getByTestId('member-reactivate').click()
  await expect(row).toHaveAttribute('data-status', 'active')
  await mpage.goto('/clothes')
  if (
    await mpage
      .getByLabel(/test email/i)
      .isVisible({ timeout: 3000 })
      .catch(() => false)
  )
    await signIn(mpage, member)
  await mpage.goto('/clothes')
  await expect(mpage.getByText(secret).first()).toBeVisible()

  // the history shows what happened, newest first
  await admin.reload()
  const mine = admin.getByTestId('audit-item').filter({ hasText: member.email }) // other members' history may sit in between
  await expect(mine.first()).toBeVisible()
  const actions = await mine.evaluateAll((els) => els.map((e) => e.getAttribute('data-action')))
  expect(actions.slice(0, 3)).toEqual(['membership.reactivated', 'membership.suspended', 'quota.set'])
  await actx.close()
  await mctx.close()
})

test('capacity warns at 80% and 90%, and new-member defaults reach only people who join afterwards', async ({
  browser,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'changes global counters and defaults, so only one browser may run it at a time',
  )
  test.setTimeout(180_000)
  const { ctx, page } = await adminPage(browser, 'adm-cap')
  const original = await withDb(
    async (db) =>
      (await db.query('select stored_bytes, max_bytes from public.global_capacity')).rows[0] as {
        stored_bytes: string
        max_bytes: string
      },
  )
  const defaults = await withDb(
    async (db) => (await db.query('select max_items from public.quota_defaults')).rows[0].max_items as number,
  )
  const before = await newMember('adm-before')
  await signIn(await (await browser.newContext()).newPage(), before) // activates with the old defaults
  try {
    await withDb((db) => db.query('update public.global_capacity set stored_bytes = 0'))
    await page.reload()
    await expect(page.getByTestId('capacity-warning')).toHaveCount(0)
    const at = async (pct: number) => {
      await withDb((db) =>
        db.query('update public.global_capacity set stored_bytes = (max_bytes * $1::numeric / 100)::bigint', [
          pct,
        ]),
      )
      await page.reload()
    }
    await at(80)
    await expect(page.getByTestId('capacity-warning')).toHaveAttribute('data-level', 'warn')
    await at(90)
    await expect(page.getByTestId('capacity-warning')).toHaveAttribute('data-level', 'critical')

    await page.getByTestId('defaults-items').fill('7')
    await page.getByTestId('defaults-save').click()
    await expect
      .poll(async () =>
        withDb(
          async (db) => (await db.query('select max_items from public.quota_defaults')).rows[0].max_items,
        ),
      )
      .toBe(7)
    const after = await newMember('adm-after')
    await signIn(await (await browser.newContext()).newPage(), after)
    await expect
      .poll(async () =>
        withDb(
          async (db) =>
            (
              await db.query(
                'select max_items from public.user_quotas where user_id = (select id from auth.users where email = $1)',
                [after.email],
              )
            ).rows[0]?.max_items,
        ),
      )
      .toBe(7)
    expect(
      await withDb(
        async (db) =>
          (
            await db.query(
              'select max_items from public.user_quotas where user_id = (select id from auth.users where email = $1)',
              [before.email],
            )
          ).rows[0].max_items,
      ),
    ).toBe(defaults)
  } finally {
    await withDb(async (db) => {
      await db.query('update public.global_capacity set stored_bytes = $1', [original.stored_bytes])
      await db.query('update public.quota_defaults set max_items = $1', [defaults])
    })
  }
  await ctx.close()
})

test('allowlist and invitations are managed from the screen, and a non-admin has no way in', async ({
  browser,
}) => {
  test.setTimeout(120_000)
  const { ctx, page } = await adminPage(browser, 'adm-acc')
  const mail = `adm-new-${Date.now()}@example.test`
  await page.getByTestId('allow-email').fill(mail.toUpperCase())
  await page.getByTestId('allow-add').click()
  await expect(page.locator(`[data-testid="allow-item"][data-email="${mail}"]`)).toBeVisible()
  await page.locator(`[data-testid="allow-item"][data-email="${mail}"]`).getByTestId('allow-remove').click()
  await expect(page.locator(`[data-testid="allow-item"][data-email="${mail}"]`)).toHaveCount(0)

  const invitee = `adm-inv-${Date.now()}@example.test`
  await page.getByTestId('invite-email').fill(invitee)
  await page.getByTestId('invite-create').click()
  const url = await page.getByTestId('invite-url').inputValue()
  const token = new URL(url).searchParams.get('invite')!
  expect(token).toMatch(/^[0-9a-f]{64}$/)
  expect(
    await withDb(
      async (db) =>
        (
          await db.query(
            "select count(*)::int n from public.invitations where encode(token_digest, 'hex') = $1",
            [token],
          )
        ).rows[0].n,
    ),
  ).toBe(0) // only a digest is stored
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('invite-created')).toHaveCount(0)
  const item = page.locator('[data-testid="invite-item"]', { hasText: invitee })
  await expect(item).toHaveAttribute('data-state', 'open')
  await item.getByTestId('invite-revoke').click()
  await expect(item).toHaveAttribute('data-state', 'revoked')
  await ctx.close()

  const plain = await newMember('adm-plain')
  const pctx = await browser.newContext()
  const p = await pctx.newPage()
  await signIn(p, plain)
  await p.getByRole('navigation').waitFor()
  await p.goto('/profile')
  await expect(p.getByTestId('admin-link')).toHaveCount(0)
  await p.goto('/profile/admin')
  await expect(p.getByTestId('admin-denied')).toBeVisible()
  await pctx.close()
})
