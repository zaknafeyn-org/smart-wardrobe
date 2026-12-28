import { expect, test, type Page } from '@playwright/test'
import { zipSync } from 'fflate'
import { readFileSync } from 'node:fs'
import { download, wardrobe } from './backup-helpers'
import { draftStored, newMember, signIn, userId, withDb } from './helpers'

/** Member A's full backup, as bytes: three garments (one archived), a published outfit with a newer draft, tags, a location. */
async function backupOf(page: Page, tag: string) {
  const a = await wardrobe(page, tag)
  await page.goto('/profile/export')
  await page.getByTestId('export-backup').getByRole('button', { name: 'Make a full backup' }).click()
  await expect(page.getByTestId('export-backup-done')).toBeVisible({ timeout: 90_000 })
  const bytes = await download(page, 'export-backup-file-0')
  return { ...a, bytes: Buffer.from(bytes) }
}
const file = (bytes: Buffer, name = 'backup.zip') => ({ name, mimeType: 'application/zip', buffer: bytes })
async function secondMember(browser: import('@playwright/test').Browser, tag: string) {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const who = await newMember(tag)
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  return { ctx, page, who, owner: await userId(who.email) }
}
const rows = (owner: string) =>
  withDb(async (db) => ({
    items: (
      await db.query(
        'select id::text, name, archived_at is not null as archived, size, brand, notes, favorite, seasons, location_id, image_id from public.clothing_items where owner = $1 order by name',
        [owner],
      )
    ).rows,
    outfits: (
      await db.query(
        'select o.id::text, v.kind, v.title, v.ratio, v.published_at from public.outfits o join public.outfit_versions v on v.outfit = o.id where o.owner = $1 order by v.kind',
        [owner],
      )
    ).rows,
    placements: (
      await db.query(
        `select v.kind, c.name, i.center_x, i.center_y, i.width, i.height, i.rotation, i.flip_x, i.z
         from public.outfit_items i join public.outfit_versions v on v.id = i.version join public.clothing_items c on c.id = i.clothing_id
         where i.owner = $1 order by v.kind, i.z`,
        [owner],
      )
    ).rows,
  }))

test('a full backup restores into a second account with editable placements, archived references and nothing of the first account', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000)
  const a = await backupOf(page, 'rt-a')
  const before = await rows(a.owner)
  const b = await secondMember(browser, 'rt-b')
  const quotasBefore = await withDb(
    async (db) =>
      (
        await db.query(
          'select max_items, max_bytes, max_outfits, max_links from public.user_quotas where user_id = $1',
          [b.owner],
        )
      ).rows[0],
  )
  await b.page.goto('/profile/restore')
  await b.page.getByTestId('restore-file').setInputFiles(file(a.bytes))
  await expect(b.page.getByTestId('restore-summary')).toContainText('3 garments (1 archived) and 1 outfits', {
    timeout: 60_000,
  })
  // the account already has "Tops", "Shirts"-style seeds: those are offered as existing entries, the new label is not
  await expect(b.page.getByTestId('restore-conflicts')).toBeVisible()
  await b.page.getByTestId('restore-start').click()
  await expect(b.page.getByTestId('restore-done')).toBeVisible({ timeout: 180_000 })
  await expect(b.page.getByTestId('restore-done')).toContainText('Restored 3 garments and 1 outfits')

  const after = await rows(b.owner)
  expect(after.items.map((i) => [i.name, i.archived])).toEqual([
    ['Blue jeans', false],
    ['Green coat', true],
    ['Red tee', false],
  ])
  expect(after.items.every((i) => i.image_id)).toBe(true)
  const tee = after.items.find((i) => i.name === 'Red tee')!
  expect(tee).toMatchObject({
    size: 'M',
    brand: '@Zara',
    notes: '=1+1, "light"',
    favorite: true,
    seasons: ['spring', 'summer'],
  })
  // new ids everywhere: nothing was copied by id
  const ids = new Set([...before.items.map((i) => i.id), ...before.outfits.map((o) => o.id)])
  for (const r of [...after.items, ...after.outfits]) expect(ids.has(r.id)).toBe(false)
  // both versions, with the placements exactly as saved, including the layer on the archived garment
  expect(after.outfits.map((o) => [o.kind, o.title])).toEqual([
    ['draft', 'Look, version two'],
    ['published', 'Look'],
  ])
  expect(after.placements).toEqual(before.placements)
  expect(after.placements.some((p) => p.name === 'Green coat')).toBe(true)
  // the restore never copies permissions or limits
  const mine = await withDb(async (db) => ({
    quotas: (
      await db.query(
        'select max_items, max_bytes, max_outfits, max_links from public.user_quotas where user_id = $1',
        [b.owner],
      )
    ).rows[0],
    role: (await db.query('select role from public.memberships where user_id = $1', [b.owner])).rows[0],
    aRole: (await db.query('select role from public.memberships where user_id = $1', [a.owner])).rows[0],
  }))
  expect(mine.quotas).toEqual(quotasBefore)
  expect(mine.role).toEqual({ role: 'user' })
  expect(await rows(a.owner)).toEqual(before) // the source account is untouched
  expect(mine.aRole).toBeDefined()

  // the restored outfit opens in the editor and can be changed and saved
  const oid = after.outfits[0]!.id
  await b.page.goto(`/outfits/${oid}/edit`)
  await expect(b.page.getByRole('button', { name: 'Select Red tee' })).toBeVisible({ timeout: 30_000 })
  await expect(b.page.getByRole('button', { name: 'Select Green coat' })).toBeVisible()
  await b.page.getByRole('textbox', { name: 'Name' }).fill('Edited after restore')
  await draftStored(b.owner, 'Edited after restore')
  await expect(b.page.getByTestId('save-status')).toHaveAttribute('data-status', 'clean', { timeout: 20_000 })
  // the archived garment is shown as archived, never silently un-archived
  expect((await rows(b.owner)).items.find((i) => i.name === 'Green coat')!.archived).toBe(true)
  await b.ctx.close()
})

test('a restore interrupted halfway resumes without duplicates, and the removal only touches what it created', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000)
  const a = await backupOf(page, 'rs-a')
  const b = await secondMember(browser, 'rs-b')
  // the second account already has a garment of its own, which nothing may touch
  await withDb(async (db) => {
    const cat = (
      await db.query("select id from public.categories where owner = $1 and seed_key = 'tops'", [b.owner])
    ).rows[0].id
    await db.query(
      "insert into public.clothing_items (owner, category_id, name, created_at) values ($1, $2, 'Mine already', now() - interval '1 day')",
      [b.owner, cat],
    )
  })
  let failing = true
  let seen = 0
  await b.page.route('**/functions/v1/upload-image', async (route) => {
    seen++
    if (failing && seen > 1) await route.abort('failed')
    else await route.continue()
  })
  await b.page.goto('/profile/restore')
  await b.page.getByTestId('restore-file').setInputFiles(file(a.bytes))
  await expect(b.page.getByTestId('restore-review')).toBeVisible({ timeout: 60_000 })
  await b.page.getByTestId('restore-start').click()
  await expect(b.page.getByTestId('restore-interrupted')).toBeVisible({ timeout: 120_000 })
  const partial = (await rows(b.owner)).items.length
  expect(partial).toBeLessThan(4) // not everything was made
  // resuming: a fresh visit, the same file, the same job
  failing = false
  await b.page.goto('/profile/restore')
  await b.page.getByTestId('restore-file').setInputFiles(file(a.bytes))
  await expect(b.page.getByTestId('restore-resumable')).toBeVisible({ timeout: 60_000 })
  await b.page.getByTestId('restore-start').click()
  await expect(b.page.getByTestId('restore-done')).toBeVisible({ timeout: 180_000 })
  const done = await rows(b.owner)
  expect(done.items.map((i) => i.name)).toEqual(['Blue jeans', 'Green coat', 'Mine already', 'Red tee'])
  expect(done.outfits).toHaveLength(2)
  expect(
    await withDb(
      async (db) =>
        (await db.query('select count(*)::int n from public.restore_jobs where owner = $1', [b.owner]))
          .rows[0].n,
    ),
  ).toBe(1)

  // a second restore of the same finished backup starts a new job; then remove it again, after confirming
  await b.page.goto('/profile/restore')
  await b.page.getByTestId('restore-file').setInputFiles(file(a.bytes))
  await expect(b.page.getByTestId('restore-review')).toBeVisible({ timeout: 60_000 })
  await b.page.route('**/functions/v1/upload-image', (r) => r.abort('failed'))
  await b.page.getByTestId('restore-start').click()
  await expect(b.page.getByTestId('restore-interrupted')).toBeVisible({ timeout: 120_000 })
  await b.page.getByTestId('restore-remove').click()
  await expect(b.page.getByTestId('restore-confirm')).toBeVisible()
  await b.page.getByTestId('restore-remove-yes').click()
  await expect(b.page.getByTestId('restore-removed')).toBeVisible({ timeout: 60_000 })
  const final = await rows(b.owner)
  expect(final.items.map((i) => i.name)).toEqual(['Blue jeans', 'Green coat', 'Mine already', 'Red tee']) // the first restore's records stay
  await b.ctx.close()
})

test('a backup that cannot be trusted is refused before anything changes', async ({ page, browser }) => {
  test.setTimeout(180_000)
  const a = await backupOf(page, 'rf-a')
  const b = await secondMember(browser, 'rf-b')
  const snapshot = () =>
    withDb(
      async (db) =>
        (
          await db.query(
            'select (select count(*)::int from public.clothing_items where owner = $1) i, (select count(*)::int from public.categories where owner = $1) c, (select count(*)::int from public.tags where owner = $1) t, (select count(*)::int from public.restore_jobs where owner = $1) j',
            [b.owner],
          )
        ).rows[0],
    )
  const before = await snapshot()
  await b.page.goto('/profile/restore')
  const input = b.page.getByTestId('restore-file')

  const { unzipSync } = await import('fflate')
  const parts = unzipSync(new Uint8Array(a.bytes))
  const json = JSON.parse(Buffer.from(parts['backup.json']!).toString())
  const make = (mutate: (j: Record<string, unknown>) => void, drop?: string) => {
    const j = structuredClone(json)
    mutate(j)
    const files: Record<string, Uint8Array> = {
      ...parts,
      'backup.json': new TextEncoder().encode(JSON.stringify(j)),
    }
    delete files['checksums.txt']
    if (drop) delete files[drop]
    return Buffer.from(zipSync(files))
  }
  const cases: [string, Buffer][] = [
    ['unsupported_version', make((j) => (j.version = 2))],
    ['backup_invalid', Buffer.from('not a zip at all')],
    ['backup_refs', make((j) => ((j.garments as { categoryId: string }[])[0]!.categoryId = 'missing'))],
    [
      'asset_missing',
      make(
        () => undefined,
        Object.keys(parts).find((k) => k.startsWith('assets/')),
      ),
    ],
  ]
  for (const [code, bytes] of cases) {
    await input.setInputFiles(file(bytes))
    await expect(b.page.getByTestId('restore-refused')).toBeVisible({ timeout: 30_000 })
    if (code !== 'backup_invalid')
      await expect(b.page.getByTestId('restore-refused')).toHaveText(
        new RegExp(
          code === 'unsupported_version'
            ? 'newer version'
            : code === 'backup_refs'
              ? 'refers to records'
              : 'missing from the file',
        ),
      )
  }
  expect(await snapshot()).toEqual(before)
  // a picture that does not match its checksum stops the restore instead of being stored
  const bad = Object.keys(parts).find((k) => k.startsWith('assets/'))!
  const tampered = {
    ...parts,
    [bad]: new Uint8Array([...parts[bad]!.slice(0, -1), parts[bad]![parts[bad]!.length - 1]! ^ 1]),
  }
  await input.setInputFiles(file(Buffer.from(zipSync(tampered))))
  await expect(b.page.getByTestId('restore-review')).toBeVisible({ timeout: 30_000 })
  await b.page.getByTestId('restore-start').click()
  await expect(b.page.getByTestId('restore-interrupted')).toBeVisible({ timeout: 120_000 })
  expect((await snapshot()).i).toBe(2) // the two intact garments only; the altered picture was never stored
  await b.ctx.close()
  void readFileSync
})

test('removing a partial restore deletes what it created, gives back the quota it used, and keeps what the account already had', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000)
  const a = await backupOf(page, 'rm-a')
  const b = await secondMember(browser, 'rm-b')
  await withDb(async (db) => {
    const cat = (
      await db.query("select id from public.categories where owner = $1 and seed_key = 'tops'", [b.owner])
    ).rows[0].id
    await db.query(
      "insert into public.clothing_items (owner, category_id, name, created_at) values ($1, $2, 'Mine already', now() - interval '1 day')",
      [b.owner, cat],
    )
    await db.query("insert into public.tags (owner, label) values ($1, 'mine')", [b.owner])
  })
  const state = () =>
    withDb(async (db) => ({
      items: (
        await db.query('select name from public.clothing_items where owner = $1 order by name', [b.owner])
      ).rows.map((r) => r.name),
      tags: (
        await db.query('select label from public.tags where owner = $1 order by label', [b.owner])
      ).rows.map((r) => r.label),
      locations: (await db.query('select count(*)::int n from public.locations where owner = $1', [b.owner]))
        .rows[0].n,
      categories: (
        await db.query('select count(*)::int n from public.categories where owner = $1', [b.owner])
      ).rows[0].n,
      usage: (
        await db.query(
          'select item_count, stored_bytes::int8 as stored_bytes, outfit_count from public.usage where user_id = $1',
          [b.owner],
        )
      ).rows[0],
    }))
  const before = await state()
  let seen = 0
  await b.page.route('**/functions/v1/upload-image', async (route) => {
    if (++seen > 1)
      await route.abort('failed') // the first garment is made, the rest fail
    else await route.continue()
  })
  await b.page.goto('/profile/restore')
  await b.page.getByTestId('restore-file').setInputFiles(file(a.bytes))
  await expect(b.page.getByTestId('restore-review')).toBeVisible({ timeout: 60_000 })
  await b.page.getByTestId('restore-start').click()
  await expect(b.page.getByTestId('restore-interrupted')).toBeVisible({ timeout: 120_000 })
  const partial = await state()
  expect(partial.items.length).toBe(before.items.length + 1) // one garment was really made
  expect(partial.usage.item_count).toBe(before.usage.item_count + 1)
  expect(partial.tags).toContain('office') // and labels from the backup
  // the confirmation says what is removed, and nothing happens until it is accepted
  await b.page.getByTestId('restore-remove').click()
  await expect(b.page.getByTestId('restore-confirm')).toBeVisible()
  expect(await state()).toEqual(partial)
  await b.page.getByTestId('restore-remove-yes').click()
  await expect(b.page.getByTestId('restore-removed')).toContainText('Removed 1 garments', { timeout: 60_000 })
  const after = await state()
  expect(after.items).toEqual(before.items)
  expect(after.tags).toEqual(before.tags)
  expect(after.locations).toBe(before.locations)
  expect(after.categories).toBe(before.categories)
  expect(after.usage.item_count).toBe(before.usage.item_count)
  expect(after.usage.outfit_count).toBe(before.usage.outfit_count)
  expect(after.items).toContain('Mine already')
  await b.ctx.close()
})
