import { expect, type Page } from '@playwright/test'
import { makePng, newMember, signIn, userId } from './helpers'

export const png = (seed: number) =>
  makePng(60, 80, (x, y) => [(x * 4 + seed * 50) % 256, (y * 3 + seed * 20) % 256, 255 - seed * 40, 255])
export const NAMES = ['Red tee', 'Blue jeans', 'Green coat']

/** Three real garments through the real upload path, so the editor loads genuine stored images. */
export async function withGarments(page: Page, tag: string) {
  const who = await newMember(tag)
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  await page.goto('/clothes/review')
  await expect(page.getByLabel('Category for all').getByRole('option', { name: 'Tops' })).toBeAttached()
  await page
    .getByTestId('review-files')
    .setInputFiles(NAMES.map((n, i) => ({ name: `${n}.png`, mimeType: 'image/png', buffer: png(i + 1) })))
  for (const n of NAMES) await page.getByLabel(`Name (optional) ${n}.png`).fill(n)
  await page.getByLabel('Category for all').selectOption({ label: 'Tops' })
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByTestId('review-summary')).toContainText('3 added', { timeout: 45_000 })
  return { who, owner: await userId(who.email) }
}
export const openEditor = async (page: Page) => {
  await page.goto('/outfits/new')
  await expect(page.getByRole('heading', { name: 'New outfit' })).toBeVisible()
}
export const pickAll = async (page: Page, names: string[]) => {
  await page.getByRole('button', { name: 'Add garment' }).click()
  for (const n of names) await page.getByRole('button', { name: n, exact: true }).click()
  await page.getByRole('button', { name: 'Close' }).click()
}
export const rotation = (page: Page, name: string) =>
  page.getByTestId('layer-rotation').and(page.locator(`[data-layer="${name}"]`))
export const layer = (page: Page, name: string) => page.getByRole('button', { name: `Select ${name}` })
export const box = async (page: Page) => (await page.getByTestId('canvas').boundingBox())!

/** Synthetic touch: first finger decides whether it is a layer or the view that moves. */
export async function touch(
  page: Page,
  steps: { type: 'down' | 'move' | 'up' | 'cancel'; id: number; x: number; y: number }[],
) {
  await page.evaluate((list) => {
    const el = document.querySelector('[data-testid=canvas]')!
    for (const s of list)
      el.dispatchEvent(
        new PointerEvent(`pointer${s.type}`, {
          pointerId: s.id,
          clientX: s.x,
          clientY: s.y,
          bubbles: true,
          pointerType: 'touch',
          isPrimary: s.id === 1,
        }),
      )
  }, steps)
}
