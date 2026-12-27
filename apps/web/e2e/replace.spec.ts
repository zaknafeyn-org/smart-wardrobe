import { expect, test, type Page } from '@playwright/test'
import { makePng, newMember, signIn, userId, withDb } from './helpers'

const sprite = (w: number, h: number, rgb: [number, number, number]) =>
  makePng(w, h, (x, y) =>
    x > w / 4 && x < (w * 3) / 4 && y > h / 4 && y < (h * 3) / 4 ? [...rgb, 255] : [0, 0, 0, 0],
  )
const noise = (n: number) => {
  let s = 12345
  return makePng(n, n, () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    return [s & 255, (s >> 8) & 255, (s >> 16) & 255, 255]
  })
}
const sweep = () =>
  fetch(`${process.env.VITE_SUPABASE_URL}/functions/v1/cleanup-reservations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
  }).then((r) => r.json())
const objects = (owner: string) =>
  withDb(async (db) =>
    (
      await db.query(
        "select name from storage.objects where bucket_id = 'wardrobe' and name like $1 order by name",
        [`${owner}/%`],
      )
    ).rows.map((r) => r.name as string),
  )

/** Adds one item through the real upload screen, so it owns its image asset. */
async function addItem(page: Page, tag: string) {
  const who = await newMember(tag)
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  await page.goto('/clothes/new')
  await page
    .getByTestId('file-input')
    .setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: sprite(200, 100, [30, 160, 90]) })
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Tops' })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Item added' })).toBeVisible()
  const owner = await userId(who.email)
  const item = await withDb(
    async (db) =>
      (await db.query('select id, image_id from public.clothing_items where owner = $1', [owner])).rows[0],
  )
  return { who, owner, itemId: item.id as string, firstAsset: item.image_id as string }
}
const openEdit = async (page: Page) => {
  await page.goto('/clothes')
  await page
    .getByRole('button', { name: /^Open / })
    .first()
    .click()
  await page.getByRole('link', { name: 'Edit' }).click()
  await expect(page.getByRole('heading', { name: 'Edit item' })).toBeVisible()
}

test('replacing an image keeps the item id, charges the difference and removes the old objects after cleanup', async ({
  page,
}) => {
  const { owner, itemId, firstAsset } = await addItem(page, 'replace')
  const before = await withDb(
    async (db) =>
      (await db.query('select stored_bytes::int s from public.usage where user_id = $1', [owner])).rows[0]
        .s as number,
  )
  await openEdit(page)
  await page
    .getByTestId('replace-file')
    .setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: sprite(120, 240, [200, 60, 60]) })
  await expect(page.getByRole('img', { name: 'Preview of the new image' })).toBeVisible()
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(page.getByText('Image replaced.')).toBeVisible()

  const row = await withDb(
    async (db) =>
      (await db.query('select id, image_id from public.clothing_items where owner = $1', [owner])).rows,
  )
  expect(row).toHaveLength(1)
  expect(row[0].id).toBe(itemId) // the same item
  expect(row[0].image_id).not.toBe(firstAsset)
  const states = await withDb(
    async (db) =>
      (
        await db.query(
          'select id, state, main_bytes + thumb_bytes as bytes from public.image_assets where owner = $1',
          [owner],
        )
      ).rows,
  )
  expect(states.find((a) => a.id === firstAsset)?.state).toBe('pending_delete')
  const fresh = states.find((a) => a.id === row[0].image_id)!
  expect(
    await withDb(
      async (db) =>
        (await db.query('select stored_bytes::int s from public.usage where user_id = $1', [owner])).rows[0]
          .s as number,
    ),
  ).toBe(fresh.bytes)
  expect(before).not.toBe(fresh.bytes) // a different size, so the charge really moved
  expect(await objects(owner)).toHaveLength(4) // both versions until cleanup confirms

  // saving other fields after replacing is not "stale": the form adopted the swap's revision
  await page.getByLabel('Name', { exact: true }).fill('Green top')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page).toHaveURL(/\/clothes$/)
  expect(
    await withDb(
      async (db) =>
        (await db.query('select name from public.clothing_items where id = $1', [itemId])).rows[0].name,
    ),
  ).toBe('Green top')

  await sweep()
  const left = await objects(owner)
  expect(left).toHaveLength(2)
  expect(left.every((k) => k.includes(row[0].image_id))).toBe(true)
  // the grid shows the new image
  await page.goto('/clothes')
  await expect
    .poll(() =>
      page
        .locator('[data-testid="grid"] img')
        .first()
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBeGreaterThan(0)
})

test('a larger replacement is refused at the byte limit with a clear reason and changes nothing', async ({
  page,
}) => {
  const { owner, firstAsset } = await addItem(page, 'replimit')
  await withDb(
    async (db) =>
      void (await db.query(
        'update public.user_quotas set max_bytes = (select stored_bytes from public.usage where user_id = $1) where user_id = $1',
        [owner],
      )),
  )
  await openEdit(page)
  await page
    .getByTestId('replace-file')
    .setInputFiles({ name: 'noise.png', mimeType: 'image/png', buffer: noise(700) })
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'storage limit' })).toBeVisible()
  expect(
    await withDb(
      async (db) =>
        (await db.query('select image_id from public.clothing_items where owner = $1', [owner])).rows[0]
          .image_id,
    ),
  ).toBe(firstAsset)
  expect(await objects(owner)).toHaveLength(2) // nothing was staged
})
