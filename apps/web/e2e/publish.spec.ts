import { expect, test } from '@playwright/test'
import { NAMES, layer, openEditor, pickAll, withGarments } from './editor-helpers'
import { signIn, withDb } from './helpers'

const publishStatus = (p: import('@playwright/test').Page) => p.getByTestId('publish-status')
const done = (p: import('@playwright/test').Page) =>
  expect(publishStatus(p)).toHaveAttribute('data-step', 'done', { timeout: 60_000 })

const published = (owner: string) =>
  withDb(
    async (db) =>
      (
        await db.query(
          `select o.id, o.revision, v.title, v.preview_asset, v.published_at::text as published_at,
              (select count(*)::int from public.outfit_items i where i.version = v.id) as layers,
              (select count(*)::int from public.outfit_versions d where d.outfit = o.id and d.kind = 'draft') as drafts,
              (select count(*)::int from public.outfit_items i join public.outfit_versions d on d.id = i.version
                 where d.outfit = o.id and d.kind = 'draft') as draft_layers,
              (select outfit_count from public.usage where user_id = o.owner) as outfit_count
           from public.outfits o join public.outfit_versions v on v.outfit = o.id and v.kind = 'published' where o.owner = $1`,
          [owner],
        )
      ).rows as {
        id: string
        revision: number
        title: string
        preview_asset: string
        published_at: string
        layers: number
        drafts: number
        draft_layers: number
        outfit_count: number
      }[],
  )

test('publish on a phone, reopen on a desktop, change a draft: the published view is unchanged until republished', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000)
  const { who, owner } = await withGarments(page, 'pub-flow')

  // ---- phone: compose, name, publish
  const phoneCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  })
  const phone = await phoneCtx.newPage()
  await signIn(phone, who)
  await expect(phone.getByTestId('tabbar')).toBeVisible()
  await openEditor(phone)
  await pickAll(phone, [NAMES[0]!, NAMES[1]!])
  await expect(publishStatus(phone)).toHaveText('')
  await expect(phone.getByRole('button', { name: 'Publish outfit' })).toBeDisabled() // no name yet
  await phone.getByRole('textbox', { name: 'Name' }).fill('Phone look')
  await phone.getByRole('button', { name: 'Publish outfit' }).click()
  await done(phone)
  await expect(phone.getByTestId('save-status')).toHaveAttribute('data-status', 'clean')
  const [first] = await published(owner)
  expect(first).toMatchObject({ title: 'Phone look', layers: 2, drafts: 0, outfit_count: 1 })
  expect(first!.preview_asset).toBeTruthy()

  // ---- desktop: the grid shows the preview, the editor opens the publication
  const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const desk = await deskCtx.newPage()
  await signIn(desk, who)
  await expect(desk.getByTestId('tabbar')).toBeVisible()
  await desk.goto('/outfits')
  const card = desk.getByTestId('outfit-grid').getByRole('link', { name: /Phone look/ })
  await expect(card).toContainText('2 layers')
  const img = card.locator('img')
  await expect(img).toBeVisible()
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0)
  await card.click()
  await expect(desk.getByTestId('layer-count')).toHaveText('2 of 30 layers')
  await expect(desk.getByRole('textbox', { name: 'Name' })).toHaveValue('Phone look')

  // ---- desktop: change it. The change is a draft; the publication stays exactly as it was.
  await pickAll(desk, [NAMES[2]!])
  await expect(desk.getByTestId('save-status')).toHaveAttribute('data-status', 'clean', { timeout: 15_000 })
  await expect(desk.getByTestId('save-status')).toContainText('published outfit is unchanged')
  const [mid] = await published(owner)
  expect(mid).toMatchObject({
    layers: 2,
    drafts: 1,
    draft_layers: 3,
    preview_asset: first!.preview_asset,
    published_at: first!.published_at,
  })

  await phone.goto('/outfits')
  const pcard = phone.getByTestId('outfit-grid').getByRole('link', { name: /Phone look/ })
  await expect(pcard).toContainText('2 layers')
  await expect(pcard).toContainText('unpublished changes')
  await phone.getByRole('button', { name: 'Drafts' }).click()
  await expect(phone.getByTestId('outfit-grid').getByRole('link', { name: /Phone look/ })).toContainText(
    '3 layers',
  )

  // ---- republish from the desktop; the phone then sees the new version
  await desk.getByRole('button', { name: 'Publish changes' }).click()
  await done(desk)
  const [after] = await published(owner)
  expect(after).toMatchObject({ layers: 3, drafts: 0, outfit_count: 1 })
  expect(after!.preview_asset).not.toBe(first!.preview_asset)
  expect(after!.published_at).not.toBe(first!.published_at)
  const old = await withDb(
    async (db) =>
      (await db.query('select state from public.image_assets where id = $1', [first!.preview_asset]))
        .rows[0] as { state: string } | undefined,
  )
  expect(old?.state).toBe('pending_delete')
  await phone.goto('/outfits')
  await expect(phone.getByTestId('outfit-grid').getByRole('link', { name: /Phone look/ })).toContainText(
    '3 layers',
  )
  await expect(layer(desk, NAMES[2]!)).toBeVisible()
  await phoneCtx.close()
  await deskCtx.close()
})

test('a replaced garment image marks the preview outdated instead of leaving it silently wrong', async ({
  page,
}) => {
  const { owner } = await withGarments(page, 'pub-stale')
  await openEditor(page)
  await pickAll(page, [NAMES[0]!])
  await page.getByRole('textbox', { name: 'Name' }).fill('Soon outdated')
  await page.getByRole('button', { name: 'Publish outfit' }).click()
  await done(page)
  await page.goto('/outfits')
  const card = page.getByTestId('outfit-grid').getByRole('link', { name: /Soon outdated/ })
  await expect(card).toBeVisible()
  await expect(card).not.toContainText('Preview outdated')

  await withDb(async (db) => {
    // what a finished replacement does: a new image on the same garment
    const g = (
      await db.query(`select image_id, id from public.clothing_items where owner = $1 and name = $2`, [
        owner,
        NAMES[0],
      ])
    ).rows[0]
    const nid = (await db.query('select gen_random_uuid() as id')).rows[0].id as string
    await db.query(
      `insert into public.image_assets (id, owner, main_key, thumb_key, width, height, thumb_width, thumb_height, main_bytes, thumb_bytes, has_alpha, source_hash, encoded_hash)
       select $2::uuid, owner, owner || '/' || ($2::uuid)::text || '/main.webp', owner || '/' || ($2::uuid)::text || '/thumb.webp', width, height, thumb_width, thumb_height, main_bytes, thumb_bytes, has_alpha, source_hash, encoded_hash
       from public.image_assets where id = $1`,
      [g.image_id, nid],
    )
    await db.query('update public.clothing_items set image_id = $2 where id = $1', [g.id, nid])
  })
  await page.reload()
  await expect(page.getByTestId('outfit-grid').getByRole('link', { name: /Soon outdated/ })).toContainText(
    'Preview outdated',
  )
  // this fake replacement has no stored image to draw from, so the refresh fails: the badge stays and the member is told
  await expect(page.getByTestId('refresh-status')).toContainText('could not be refreshed')
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})
