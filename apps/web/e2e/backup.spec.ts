import { expect, test, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import { parseBackup, parseManifest } from '@smart-wardrobe/transfer'
import { NAMES, openEditor, pickAll, withGarments } from './editor-helpers'
import { newMember, signIn, withDb } from './helpers'

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const isWebp = (b: Uint8Array) =>
  Buffer.from(b.subarray(0, 4)).toString() === 'RIFF' && Buffer.from(b.subarray(8, 12)).toString() === 'WEBP'

/** Three garments, one published outfit with a newer draft, one archived garment, and real-looking attributes. */
async function wardrobe(page: Page, tag: string) {
  const { who, owner } = await withGarments(page, tag)
  await openEditor(page)
  await pickAll(page, NAMES)
  await page.getByRole('textbox', { name: 'Name' }).fill('Look')
  await page.getByRole('button', { name: 'Publish outfit' }).click()
  await expect(page.getByTestId('publish-status')).toHaveAttribute('data-step', 'done', { timeout: 60_000 })
  await page.getByRole('textbox', { name: 'Name' }).fill('Look, version two')
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'clean', { timeout: 15_000 })
  await withDb(async (db) => {
    const tagId = (
      await db.query("insert into public.tags (owner, label) values ($1, 'office') returning id", [owner])
    ).rows[0].id
    const locId = (
      await db.query("insert into public.locations (owner, label) values ($1, 'Home') returning id", [owner])
    ).rows[0].id
    const tee = (
      await db.query('select id from public.clothing_items where owner = $1 and name = $2', [
        owner,
        'Red tee',
      ])
    ).rows[0].id
    await db.query('insert into public.clothing_tags (owner, item_id, tag_id) values ($1, $2, $3)', [
      owner,
      tee,
      tagId,
    ])
    await db.query(
      "update public.clothing_items set location_id = $2, size = 'M', brand = '@Zara', notes = '=1+1, \"light\"', seasons = '{spring,summer}', favorite = true where id = $1",
      [tee, locId],
    )
    await db.query(
      "update public.clothing_items set archived_at = now() where owner = $1 and name = 'Green coat'",
      [owner],
    )
  })
  return { who, owner }
}
async function download(page: Page, testId: string): Promise<Uint8Array> {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()])
  return new Uint8Array(readFileSync((await dl.path())!))
}

test('the three exports contain what they promise and nothing else, and the garment ZIP imports into another account', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000)
  const { owner, who } = await wardrobe(page, 'backup')
  await page.goto('/profile/export')
  await expect(page.getByRole('heading', { name: 'Export and back up' })).toBeVisible()

  // ---- garments: active only, importable contract, formula text escaped
  await page.getByTestId('export-garments').getByRole('button', { name: 'Export garments' }).click()
  await expect(page.getByTestId('export-garments-done')).toBeVisible({ timeout: 60_000 })
  const gz = unzipSync(await download(page, 'export-garments-file-0'))
  const manifestText = Buffer.from(gz['manifest.csv']!).toString()
  const m = parseManifest(manifestText)
  expect(m.issues).toEqual([])
  expect(m.rows.map((r) => r.name).sort()).toEqual(['Blue jeans', 'Red tee']) // the archived coat stays out
  const tee = m.rows.find((r) => r.name === 'Red tee')!
  expect(tee).toMatchObject({
    tags: ['office'],
    location: 'Home',
    size: 'M',
    brand: '@Zara',
    notes: '=1+1, "light"',
    favorite: true,
    seasons: ['spring', 'summer'],
    category: 'Tops',
  })
  expect(manifestText).toContain("'@Zara")
  expect(manifestText).toContain("'=1+1")
  for (const r of m.rows) expect(isWebp(gz[r.image]!)).toBe(true)
  expect(Object.keys(gz).sort()).toEqual(['manifest.csv', ...m.rows.map((r) => r.image)].sort())

  // ---- rendered outfits: the publication only, with its picture
  await page.getByTestId('export-outfits').getByRole('button', { name: 'Export outfits' }).click()
  await expect(page.getByTestId('export-outfits-done')).toBeVisible({ timeout: 60_000 })
  const oz = unzipSync(await download(page, 'export-outfits-file-0'))
  const om = Buffer.from(oz['manifest.csv']!).toString().trim().split('\n')
  expect(om).toHaveLength(2)
  expect(om[1]).toContain('outfits/look.webp,Look,') // the published title, not the draft's
  expect(om[1]).not.toContain('version two')
  expect(isWebp(oz['outfits/look.webp']!)).toBe(true)

  // ---- full backup: validated, local ids, archived garment and both versions, checksums
  await page.getByTestId('export-backup').getByRole('button', { name: 'Make a full backup' }).click()
  await expect(page.getByTestId('export-backup-done')).toBeVisible({ timeout: 90_000 })
  const bz = unzipSync(await download(page, 'export-backup-file-0'))
  const text = Buffer.from(bz['backup.json']!).toString()
  const b = parseBackup(text)
  expect(b.garments.map((g) => [g.name, g.archived]).sort()).toEqual([
    ['Blue jeans', false],
    ['Green coat', true],
    ['Red tee', false],
  ])
  expect(b.assets).toHaveLength(3)
  const o = b.outfits[0]!
  expect(b.outfits).toHaveLength(1)
  expect(o.published!.meta.title).toBe('Look')
  expect(o.draft!.meta.title).toBe('Look, version two')
  expect(o.published!.composition.items).toHaveLength(3)
  const coat = b.garments.find((g) => g.name === 'Green coat')!
  expect(o.published!.composition.items.some((p) => p.clothingId === coat.id)).toBe(true) // archived reference kept
  expect(b.tags.map((t) => t.label)).toEqual(['office'])
  expect(b.garments.find((g) => g.name === 'Red tee')!.favorite).toBe(true)
  const sums = new Map(
    Buffer.from(bz['checksums.txt']!)
      .toString()
      .trim()
      .split('\n')
      .map((l) => [l.slice(66), l.slice(0, 64)]),
  )
  expect(sums.size).toBe(4)
  expect(sums.get('backup.json')).toBe(sha(bz['backup.json']!))
  for (const a of b.assets) {
    expect(isWebp(bz[a.path]!)).toBe(true)
    expect(sha(bz[a.path]!)).toBe(a.sha256)
    expect(sums.get(a.path)).toBe(a.sha256)
  }
  // nothing about the account
  const ids = await withDb(async (db) =>
    (await db.query('select id::text from public.clothing_items where owner = $1', [owner])).rows.map(
      (r) => r.id as string,
    ),
  )
  for (const needle of [owner, who.email, ...ids]) expect(text).not.toContain(needle)
  expect(text).not.toMatch(/role|token|invitation|quota|supabase|storage/i)

  // ---- the garment ZIP is importable into another account
  const other = await browser.newContext()
  const p2 = await other.newPage()
  const second = await newMember('backup-second')
  await signIn(p2, second)
  await expect(p2.getByTestId('tabbar')).toBeVisible()
  await p2.goto('/profile/import')
  await p2.getByTestId('import-file').setInputFiles({
    name: 'garments.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      await (async () => {
        const [dl] = await Promise.all([
          page.waitForEvent('download'),
          page.getByTestId('export-garments-file-0').click(),
        ])
        return readFileSync((await dl.path())!)
      })(),
    ),
  })
  await expect(p2.getByTestId('import-review')).toBeVisible({ timeout: 60_000 })
  await expect(p2.getByTestId('import-summary')).toContainText('2 of 2 garments are ready')
  await p2.getByTestId('import-needs').getByRole('button', { name: 'Approve all' }).click()
  await p2.getByTestId('import-start').click()
  await expect(p2.getByTestId('import-result')).toContainText('2 imported, 0 failed', { timeout: 120_000 })
  const imported = await withDb(async (db) => {
    const uid = (await db.query('select id from auth.users where email = $1', [second.email])).rows[0].id
    return (
      await db.query(
        `select i.name, i.size, i.brand, i.notes, i.favorite, i.seasons, (select l.label from public.locations l where l.id = i.location_id) as location,
                (select coalesce(array_agg(t.label), '{}') from public.clothing_tags ct join public.tags t on t.id = ct.tag_id where ct.item_id = i.id) as tags
         from public.clothing_items i where i.owner = $1 order by i.name`,
        [uid],
      )
    ).rows
  })
  expect(imported).toHaveLength(2)
  expect(imported[1]).toMatchObject({
    name: 'Red tee',
    size: 'M',
    brand: '@Zara',
    notes: '=1+1, "light"',
    favorite: true,
    seasons: ['spring', 'summer'],
    location: 'Home',
    tags: ['office'],
  })
  await other.close()
})
