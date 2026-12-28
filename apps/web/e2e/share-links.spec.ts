import { expect, test, type Browser, type Page } from '@playwright/test'
import { wardrobe } from './backup-helpers'
import { NAMES, openEditor, pickAll, withGarments } from './editor-helpers'
import { draftStored, withDb } from './helpers'

const FN = () => `${process.env.VITE_SUPABASE_URL}/functions/v1/resolve-share`
const secretOf = (url: string) => url.split('#')[1]!
const rawMeta = async (browser: Browser, secret: string) => {
  const ctx = await browser.newContext()
  const r = await ctx.request.post(FN(), { data: { token: secret, rendition: 'meta' } })
  const out = { status: r.status(), text: await r.text() }
  await ctx.close()
  return out
}
async function create(
  page: Page,
  o: { on?: string[]; off?: string[]; expiry?: string; download?: boolean } = {},
) {
  for (const f of o.on ?? []) await page.getByTestId(`share-field-${f}`).check()
  for (const f of o.off ?? []) await page.getByTestId(`share-field-${f}`).uncheck()
  if (o.expiry) await page.getByTestId('share-expiry').selectOption(o.expiry)
  if (o.download) await page.getByTestId('share-allow-download').check()
  await page.getByTestId('share-create').click()
  await expect(page.getByTestId('share-created')).toBeVisible()
  const url = await page.getByTestId('share-url').inputValue()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('share-created')).toHaveCount(0)
  return url
}

test('an owner makes two links with different fields, sees them in the list, and revokes one', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000)
  const a = await wardrobe(page, 'sl-ui')
  const outfit = await withDb(
    async (db) =>
      (await db.query('select id from public.outfits where owner = $1', [a.owner])).rows[0].id as string,
  )
  await page.goto(`/outfits/${outfit}/edit`)
  await expect(page.getByTestId('share-links')).toBeVisible({ timeout: 30_000 })

  // by default only the name and description are on, and the warning is shown
  await expect(page.getByTestId('share-field-name')).toBeChecked()
  await expect(page.getByTestId('share-field-description')).toBeChecked()
  for (const f of ['tags', 'mood', 'occasion', 'seasons', 'garment_names', 'brands', 'sizes'])
    await expect(page.getByTestId(`share-field-${f}`)).not.toBeChecked()
  await expect(page.getByTestId('share-warning')).toContainText('future values')

  const plain = await create(page)
  const detailed = await create(page, {
    on: ['garment_names', 'brands', 'sizes', 'tags'],
    download: true,
    expiry: '7d',
  })
  expect(plain).toMatch(/\/share#[A-Za-z0-9_-]{43}$/)
  expect(plain).not.toBe(detailed)

  // the server holds only digests: neither secret is stored anywhere
  const stored = await withDb(
    async (db) =>
      (
        await db.query(
          "select count(*)::int n from public.share_links where owner = $1 and encode(token_digest, 'hex') in ($2, $3)",
          [a.owner, secretOf(plain), secretOf(detailed)],
        )
      ).rows[0].n as number,
  )
  expect(stored).toBe(0)
  const rows = await withDb(
    async (db) =>
      (
        await db.query(
          'select fields, allow_download, expires_at from public.share_links where owner = $1 order by created_at',
          [a.owner],
        )
      ).rows,
  )
  expect(rows[0]).toMatchObject({ fields: ['name', 'description'], allow_download: false, expires_at: null })
  expect(rows[1].fields.sort()).toEqual(
    ['brands', 'garment_names', 'name', 'description', 'sizes', 'tags'].sort(),
  )
  expect(rows[1].allow_download).toBe(true)
  const days = (new Date(rows[1].expires_at).getTime() - Date.now()) / 86_400_000
  expect(days).toBeGreaterThan(6.9)
  expect(days).toBeLessThan(7.1)

  // a link lists without its address, with its fields and status
  await expect(page.getByTestId('share-item')).toHaveCount(2)
  await expect(page.getByTestId('share-item').first()).toContainText('Sizes')
  await expect(page.getByTestId('share-list')).not.toContainText(secretOf(plain))

  // each link reveals only its own fields, raw
  const m1 = await rawMeta(browser, secretOf(plain))
  const m2 = await rawMeta(browser, secretOf(detailed))
  expect(m1.status).toBe(200)
  expect(m1.text).not.toMatch(/"size"|"brand"|garments|tags/)
  expect(m2.text).toContain('"size":"M"')
  expect(m2.text).toContain('"tags":[]') // the outfit's own tags, of which it has none

  // revoking one through the screen: asks first, then the next fetch is unavailable and the other still works
  const newest = page.getByTestId('share-item').first() // list is newest first: the detailed link
  await page.getByTestId('share-item').nth(1).getByTestId('share-revoke').click()
  await expect(page.getByTestId('share-confirm')).toBeVisible()
  expect((await rawMeta(browser, secretOf(plain))).status).toBe(200) // nothing happens before the answer
  await page.getByTestId('share-revoke-yes').click()
  await expect(page.getByTestId('share-item').nth(1)).toHaveAttribute('data-status', 'revoked')
  expect((await rawMeta(browser, secretOf(plain))).status).toBe(404)
  expect((await rawMeta(browser, secretOf(detailed))).status).toBe(200)
  await expect(newest).toHaveAttribute('data-status', 'active')

  // the link cap is explained, not silent
  await withDb((db) => db.query('update public.user_quotas set max_links = 1 where user_id = $1', [a.owner]))
  await page.getByTestId('share-create').click()
  await expect(page.getByTestId('share-error')).toContainText('limit of active links')
  expect(
    (await withDb(
      async (db) =>
        (await db.query('select count(*)::int n from public.share_links where owner = $1', [a.owner])).rows[0]
          .n,
    )) as number,
  ).toBe(2)
})

test('an unpublished outfit has no share panel, and republishing keeps its links working with the new content', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000)
  const { owner } = await withGarments(page, 'sl-re')
  await openEditor(page)
  await pickAll(page, [NAMES[0]!, NAMES[1]!])
  await page.getByRole('textbox', { name: 'Name' }).fill('First name')
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'clean', { timeout: 15_000 })
  await expect(page.getByTestId('share-links')).toHaveCount(0)
  await page.getByRole('button', { name: 'Publish outfit' }).click()
  await expect(page.getByTestId('publish-status')).toHaveAttribute('data-step', 'done', { timeout: 60_000 })
  await expect(page.getByTestId('share-links')).toBeVisible()
  const url = await create(page)
  const first = await rawMeta(browser, secretOf(url))
  expect(JSON.parse(first.text).name).toBe('First name')

  await page.getByRole('textbox', { name: 'Name' }).fill('Second name')
  await draftStored(owner, 'Second name')
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'clean', { timeout: 15_000 })
  expect(JSON.parse((await rawMeta(browser, secretOf(url))).text).name).toBe('First name') // a draft is not public
  await page.getByRole('button', { name: 'Publish changes' }).click()
  await expect(page.getByTestId('publish-status')).toHaveAttribute('data-step', 'done', { timeout: 60_000 })
  expect(JSON.parse((await rawMeta(browser, secretOf(url))).text).name).toBe('Second name') // the same link, the new publication
  expect(
    await withDb(
      async (db) =>
        (await db.query('select count(*)::int n from public.share_links where owner = $1', [owner])).rows[0]
          .n,
    ),
  ).toBe(1)
})

test('deleting a garment permanently names the links that stop working, and removes them with the publication', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000)
  const { owner } = await withGarments(page, 'sl-purge')
  await openEditor(page)
  await pickAll(page, [NAMES[0]!])
  await page.getByRole('textbox', { name: 'Name' }).fill('Just the tee')
  await page.getByRole('button', { name: 'Publish outfit' }).click()
  await expect(page.getByTestId('publish-status')).toHaveAttribute('data-step', 'done', { timeout: 60_000 })
  const url = await create(page)
  await create(page)
  expect((await rawMeta(browser, secretOf(url))).status).toBe(200)

  await page.goto('/clothes')
  await page.getByRole('button', { name: `Open ${NAMES[0]}` }).click()
  await page.getByRole('button', { name: 'Archive', exact: true }).click()
  await page.getByRole('button', { name: 'Delete permanently' }).click()
  const dialog = page.getByTestId('purge-dialog')
  await expect(dialog.getByTestId('purge-links')).toContainText('2 share links will stop working')
  await dialog.getByLabel('I understand this cannot be undone').check()
  await dialog.getByRole('button', { name: 'Delete permanently' }).click()
  await expect(page.getByTestId('purge-dialog')).toHaveCount(0)

  expect(
    await withDb(
      async (db) =>
        (await db.query('select count(*)::int n from public.share_links where owner = $1', [owner])).rows[0]
          .n,
    ),
  ).toBe(0)
  expect((await rawMeta(browser, secretOf(url))).status).toBe(404)
})
