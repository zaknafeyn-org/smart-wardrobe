import { expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { NAMES, openEditor, pickAll, withGarments } from './editor-helpers'
import { draftStored, withDb } from './helpers'

/** Three garments, one published outfit with a newer draft, one archived garment, and real-looking attributes. */
export async function wardrobe(page: Page, tag: string) {
  const { who, owner } = await withGarments(page, tag)
  await openEditor(page)
  await pickAll(page, NAMES)
  await page.getByRole('textbox', { name: 'Name' }).fill('Look')
  await page.getByRole('button', { name: 'Publish outfit' }).click()
  await expect(page.getByTestId('publish-status')).toHaveAttribute('data-step', 'done', { timeout: 60_000 })
  await page.getByRole('textbox', { name: 'Name' }).fill('Look, version two')
  await draftStored(owner, 'Look, version two')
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
export async function download(page: Page, testId: string): Promise<Uint8Array> {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testId).click()])
  return new Uint8Array(readFileSync((await dl.path())!))
}
