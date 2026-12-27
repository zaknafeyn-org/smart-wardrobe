import { expect, test, type Browser, type Page } from '@playwright/test'
import { createHash, randomBytes } from 'node:crypto'
import { wardrobe } from './backup-helpers'
import { makePng, withDb } from './helpers'

const secret = () => randomBytes(32).toString('base64url')
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const ALL = ['name', 'description', 'tags', 'mood', 'occasion', 'seasons', 'garment_names', 'brands', 'sizes']
const FN = /\/functions\/v1\/resolve-share$/

/** Links are made by the 11b screen; here they are inserted so the public side can be tested on its own. */
async function link(owner: string, s: string, fields: string[], extra: { download?: boolean } = {}) {
  return withDb(async (db) => {
    const o = (await db.query('select id from public.outfits where owner = $1', [owner])).rows[0].id
    const r = await db.query(
      "insert into public.share_links (owner, outfit, token_digest, fields, allow_download) values ($1, $2, decode($3, 'hex'), $4, $5) returning id",
      [owner, o, digest(s), fields, extra.download ?? false],
    )
    return { id: r.rows[0].id as string, outfit: o as string }
  })
}
interface Seen {
  url: string
  status: number
  text: string
  type: string
  headers: Record<string, string>
}
/** Opens a link in a fresh, signed-out context and records every answer from the public endpoint. */
async function visit(browser: Browser, s: string, wait = 'share-state,share-ready') {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const seen: Seen[] = []
  const urls: string[] = []
  page.on('request', (r) => urls.push(r.url()))
  page.on('response', async (r) => {
    if (FN.test(r.url()))
      seen.push({
        url: r.url(),
        status: r.status(),
        type: r.headers()['content-type'] ?? '',
        text: (r.headers()['content-type'] ?? '').includes('json') ? await r.text().catch(() => '') : '',
        headers: r.headers(),
      })
  })
  await page.goto(`/share#${s}`)
  await page
    .locator(
      wait
        .split(',')
        .map((t) => `[data-testid="${t}"]`)
        .join(','),
    )
    .first()
    .waitFor({ timeout: 30_000 })
  return { ctx, page, seen, urls }
}

async function published(page: Page, tag: string) {
  const a = await wardrobe(page, tag)
  return a
}

test('two links reveal different fields, drafts stay private and nothing identifying is disclosed', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000)
  const a = await published(page, 'share-a')
  const s1 = secret()
  const s2 = secret()
  const { outfit } = await link(a.owner, s1, ALL, { download: true })
  await link(a.owner, s2, ['name'])

  const v1 = await visit(browser, s1, 'share-image')
  const v2 = await visit(browser, s2, 'share-image')

  // different fields, even in the raw JSON
  await expect(v1.page.getByTestId('share-name')).toHaveText('Look') // the publication, not the newer draft
  await expect(v1.page.getByTestId('share-garments')).toContainText('Red tee')
  await expect(v1.page.getByTestId('share-garments')).toContainText('@Zara')
  await expect(v1.page.getByTestId('share-garments')).toContainText('size M')
  await expect(v1.page.getByTestId('share-download')).toBeVisible()
  await expect(v2.page.getByTestId('share-name')).toHaveText('Look')
  await expect(v2.page.getByTestId('share-garments')).toHaveCount(0)
  await expect(v2.page.getByTestId('share-download')).toHaveCount(0)
  const meta1 = v1.seen.find((x) => x.type.includes('json'))!
  const meta2 = v2.seen.find((x) => x.type.includes('json'))!
  expect(meta1.text).toContain('"size":"M"')
  expect(meta2.text).not.toMatch(/"size"|"brand"|garments|tags|description|Zara|office/)
  expect(JSON.parse(meta2.text)).toEqual({
    state: 'ready',
    ratio: '4:5',
    download: false,
    name: 'Look',
    stamp: expect.any(String),
  })

  // nothing identifying or private, in any body or URL the visitor saw
  for (const v of [v1, v2]) {
    const all = v.seen.map((x) => x.text).join('\n')
    for (const needle of [
      a.owner,
      outfit,
      a.who.email,
      '=1+1',
      'light',
      'wardrobe/',
      'image_assets',
      'Look, version two',
    ])
      expect(all, needle).not.toContain(needle)
    expect(
      v.urls.filter((u) => u.includes('/storage/v1') || u.includes('/rest/v1') || u.includes('/auth/v1')),
    ).toEqual([])
    expect(v.urls.filter((u) => u.includes(v === v1 ? s1 : s2))).toEqual([]) // the secret is never in a URL
    for (const x of v.seen) {
      expect(x.headers['cache-control']).toContain('no-store')
      expect(x.headers['referrer-policy']).toBe('no-referrer')
      expect(x.headers['x-robots-tag']).toContain('noindex')
    }
  }
  // the picture is real and arrived as bytes through the checked endpoint
  expect(v1.seen.some((x) => x.type === 'image/webp' && x.status === 200)).toBe(true)
  expect(
    await v1.page.getByTestId('share-image').evaluate((i: HTMLImageElement) => i.naturalWidth),
  ).toBeGreaterThan(0)
  // the page asks the search engines and referrers to stay away
  expect(await v1.page.locator('meta[name=robots]').getAttribute('content')).toContain('noindex')
  await v1.ctx.close()
  await v2.ctx.close()
})

test('revoked, expired, deleted, suspended and invented links all look the same, and revocation blocks the next fetch', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000)
  const a = await published(page, 'share-r')
  const live = secret()
  const revoked = secret()
  const expired = secret()
  const deleted = secret()
  const suspended = secret()
  const l = {
    live: await link(a.owner, live, ['name']),
    revoked: await link(a.owner, revoked, ['name']),
    expired: await link(a.owner, expired, ['name']),
  }
  const ok = await visit(browser, live, 'share-image')
  await expect(ok.page.getByTestId('share-name')).toBeVisible()

  // revoke while the page is open: the very next fetch is unavailable, the other link is untouched
  const r1 = await visit(browser, revoked, 'share-image')
  await withDb((db) =>
    db.query('update public.share_links set revoked_at = now() where id = $1', [l.revoked.id]),
  )
  const again = await r1.page
    .context()
    .request.post(`${process.env.VITE_SUPABASE_URL}/functions/v1/resolve-share`, {
      data: { token: revoked, rendition: 'meta' },
    })
  const againImg = await r1.page
    .context()
    .request.post(`${process.env.VITE_SUPABASE_URL}/functions/v1/resolve-share`, {
      data: { token: revoked, rendition: 'image' },
    })
  expect([again.status(), againImg.status()]).toEqual([404, 404])
  await withDb((db) =>
    db.query("update public.share_links set expires_at = now() - interval '1 second' where id = $1", [
      l.expired.id,
    ]),
  )
  const still = await ok.page
    .context()
    .request.post(`${process.env.VITE_SUPABASE_URL}/functions/v1/resolve-share`, {
      data: { token: live, rendition: 'meta' },
    })
  expect(still.status()).toBe(200)

  // a link on an outfit that is then deleted, and one whose owner is suspended
  const o2 = await withDb(async (db) => {
    const cat = (await db.query('select outfit from public.share_links where id = $1', [l.live.id])).rows[0]
      .outfit
    return cat as string
  })
  await link(a.owner, deleted, ['name'])
  await link(a.owner, suspended, ['name'])
  const probe = async (token: string, rendition: 'meta' | 'image') => {
    const res = await ok.page
      .context()
      .request.post(`${process.env.VITE_SUPABASE_URL}/functions/v1/resolve-share`, {
        data: { token, rendition },
      })
    return `${res.status()}|${await res.text()}|${['cache-control', 'content-type', 'referrer-policy', 'x-robots-tag'].map((h) => res.headers()[h]).join(',')}`
  }
  const invented = secret()
  const baseline = { meta: await probe(invented, 'meta'), image: await probe(invented, 'image') }
  expect(baseline.meta.startsWith('404|{"state":"unavailable"}|')).toBe(true)
  for (const t of [revoked, expired]) {
    expect(await probe(t, 'meta')).toBe(baseline.meta)
    expect(await probe(t, 'image')).toBe(baseline.image)
  }
  await withDb((db) =>
    db.query("update public.memberships set status = 'suspended' where user_id = $1", [a.owner]),
  )
  for (const t of [live, suspended]) {
    expect(await probe(t, 'meta')).toBe(baseline.meta)
    expect(await probe(t, 'image')).toBe(baseline.image)
  }
  await withDb((db) =>
    db.query("update public.memberships set status = 'active' where user_id = $1", [a.owner]),
  )
  expect((await probe(live, 'meta')).startsWith('200|')).toBe(true)
  await withDb((db) => db.query('delete from public.outfits where id = $1', [o2]))
  for (const t of [live, deleted, suspended]) {
    expect(await probe(t, 'meta')).toBe(baseline.meta)
    expect(await probe(t, 'image')).toBe(baseline.image)
  }
  // what the page shows for any of them
  const gone = await visit(browser, deleted)
  await expect(gone.page.getByTestId('share-state')).toHaveAttribute('data-state', 'unavailable')
  const nonsense = await visit(browser, 'not-a-token')
  await expect(nonsense.page.getByTestId('share-state')).toHaveAttribute('data-state', 'unavailable')
  for (const c of [ok.ctx, r1.ctx, gone.ctx, nonsense.ctx]) await c.close()
})

const sprite = (w: number, h: number) =>
  makePng(w, h, (x, y) =>
    x > w / 4 && x < (w * 3) / 4 && y > h / 4 && y < (h * 3) / 4 ? [200, 60, 60, 255] : [0, 0, 0, 0],
  )

test('replacing a garment image shows a refresh state without the old picture, then the new render', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000)
  const a = await published(page, 'share-p')
  const s = secret()
  await link(a.owner, s, ['name'])
  const first = await visit(browser, s, 'share-image')
  const imgBytes = async (v: Awaited<ReturnType<typeof visit>>) =>
    createHash('sha256')
      .update(
        Buffer.from(
          await (
            await v.ctx.request.post(`${process.env.VITE_SUPABASE_URL}/functions/v1/resolve-share`, {
              data: { token: s, rendition: 'image' },
            })
          ).body(),
        ),
      )
      .digest('hex')
  const oldHash = await imgBytes(first)

  // the owner replaces a garment image; the stored preview no longer matches
  await page.goto('/clothes')
  await page.getByRole('button', { name: 'Open Red tee' }).click()
  await page.getByRole('link', { name: 'Edit' }).click()
  await page
    .getByTestId('replace-file')
    .setInputFiles({ name: 'tall.png', mimeType: 'image/png', buffer: sprite(120, 240) })
  await expect(page.getByRole('img', { name: 'Preview of the new image' })).toBeVisible()
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(page.getByText('Image replaced.')).toBeVisible()

  const during = await first.ctx.request.post(`${process.env.VITE_SUPABASE_URL}/functions/v1/resolve-share`, {
    data: { token: s, rendition: 'image' },
  })
  expect(during.status()).toBe(409)
  expect(await during.json()).toEqual({ state: 'refreshing' })
  const meta = await first.ctx.request.post(`${process.env.VITE_SUPABASE_URL}/functions/v1/resolve-share`, {
    data: { token: s, rendition: 'meta' },
  })
  expect(await meta.json()).toEqual({ state: 'refreshing' })
  const fresh = await visit(browser, s, 'share-state')
  await expect(fresh.page.getByTestId('share-state')).toHaveAttribute('data-state', 'refreshing')

  // the owner's app redraws the preview when the grid opens; the open public page then picks it up on its own
  await page.goto('/outfits')
  await expect(page.getByTestId('outfit-grid').getByRole('link', { name: /Look/ })).not.toContainText(
    'Preview outdated',
    { timeout: 60_000 },
  )
  await expect(fresh.page.getByTestId('share-image')).toBeVisible({ timeout: 40_000 })
  expect(await imgBytes(first)).not.toBe(oldHash)
  await first.ctx.close()
  await fresh.ctx.close()
})

test('the owner opening their own link sees the same restricted view, and the public route needs no account', async ({
  page,
}) => {
  test.setTimeout(240_000)
  const a = await published(page, 'share-o')
  const s = secret()
  await link(a.owner, s, ['name'])
  await page.goto(`/share#${s}`)
  await expect(page.getByTestId('share-name')).toHaveText('Look')
  await expect(page.getByTestId('share-garments')).toHaveCount(0)
  await expect(page.getByTestId('tabbar')).toHaveCount(0) // no app chrome on a public page
})
