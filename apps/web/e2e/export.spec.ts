import { expect, test, type Download, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { box, openEditor, pickAll, touch, withGarments } from './editor-helpers'

/** Pixels of an exported file, decoded in the browser. */
async function inspect(page: Page, file: Buffer, type: string) {
  return page.evaluate(
    async ({ b64, type }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const bmp = await createImageBitmap(new Blob([bytes], { type }))
      const c = document.createElement('canvas')
      c.width = bmp.width
      c.height = bmp.height
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(bmp, 0, 0)
      const px = (x: number, y: number) => Array.from(g.getImageData(x, y, 1, 1).data)
      return { w: bmp.width, h: bmp.height, corner: px(2, 2), center: px(bmp.width >> 1, bmp.height >> 1) }
    },
    { b64: file.toString('base64'), type },
  )
}
const bytesOf = async (d: Download) => readFileSync((await d.path())!)
const prepare = async (page: Page, kind: 'PNG' | 'JPEG') => {
  await page.getByRole('button', { name: `Prepare ${kind}` }).click()
  await expect(page.getByTestId('export').getByRole('status')).toContainText('is ready', { timeout: 30_000 })
}
const downloadNow = async (page: Page, name = 'Download') => {
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name, exact: true }).click(),
  ])
  return d
}
const setBackground = async (page: Page, mode: 'White' | 'Transparent' | 'Custom color') =>
  page.getByRole('combobox', { name: 'Background' }).selectOption({ label: mode })

test.describe('download path (no native sharing)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
      Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
    })
  })

  test('PNG keeps alpha on a transparent canvas, JPEG gets a white matte, and neither shows the editor checkerboard', async ({
    page,
  }) => {
    await withGarments(page, 'ex-alpha')
    await openEditor(page)
    await pickAll(page, ['Red tee'])
    await setBackground(page, 'Transparent')
    await prepare(page, 'PNG')
    const png = await bytesOf(await downloadNow(page))
    const p = await inspect(page, png, 'image/png')
    expect([p.w, p.h]).toEqual([1638, 2048])
    expect(p.corner[3]).toBe(0) // transparent, not the checkerboard
    expect(p.center[3]).toBe(255) // the garment
    await prepare(page, 'JPEG')
    const jpg = await inspect(page, await bytesOf(await downloadNow(page)), 'image/jpeg')
    for (const v of jpg.corner.slice(0, 3)) expect(v).toBeGreaterThanOrEqual(250)
    expect(jpg.corner[3]).toBe(255)
  })

  test('a set background is painted in both formats; the white matte only replaces a missing one', async ({
    page,
  }) => {
    await withGarments(page, 'ex-bg')
    await openEditor(page)
    await pickAll(page, ['Red tee'])
    await setBackground(page, 'Custom color')
    await page.getByLabel('Pick a background color').fill('#336699')
    await prepare(page, 'PNG')
    expect((await inspect(page, await bytesOf(await downloadNow(page)), 'image/png')).corner).toEqual([
      51, 102, 153, 255,
    ])
    await prepare(page, 'JPEG')
    const j = (await inspect(page, await bytesOf(await downloadNow(page)), 'image/jpeg')).corner
    ;[51, 102, 153].forEach((v, i) => expect(Math.abs(j[i]! - v)).toBeLessThanOrEqual(4))
  })

  test('every ratio exports at the same long side without stretching, and keeps each layer where it was', async ({
    page,
  }) => {
    await withGarments(page, 'ex-ratio')
    await openEditor(page)
    await pickAll(page, ['Red tee', 'Blue jeans'])
    const where = () =>
      page.evaluate(() => {
        const ed = (window as never as { __editor: { nodeCenter(id: string): { x: number; y: number } } })
          .__editor
        const f = document
          .querySelector('[data-testid=canvas]')!
          .getAttribute('data-frame')!
          .split(',')
          .map(Number) as [number, number, number, number]
        return {
          ratio: f[2] / f[3],
          at: Array.from(document.querySelectorAll('[data-layer-id]')).map((el) => {
            const c = ed.nodeCenter(el.getAttribute('data-layer-id')!)
            return [(c.x - f[0]) / f[2], (c.y - f[1]) / f[3]]
          }),
        }
      })
    const base = await where()
    expect(base.ratio).toBeCloseTo(0.8, 2)
    for (const [label, ratio, size] of [
      ['Square 1:1', 1, [2048, 2048]],
      ['Landscape 5:4', 1.25, [2048, 1638]],
      ['Portrait 4:5', 0.8, [1638, 2048]],
    ] as const) {
      await page.getByLabel('Frame ratio').selectOption({ label })
      await expect.poll(async () => (await where()).ratio).toBeCloseTo(ratio, 2)
      const now = await where()
      now.at.forEach((c, i) => {
        expect(c[0]).toBeCloseTo(base.at[i]![0]!, 2)
        expect(c[1]).toBeCloseTo(base.at[i]![1]!, 2)
      })
      await prepare(page, 'PNG')
      const got = await inspect(page, await bytesOf(await downloadNow(page)), 'image/png')
      expect([got.w, got.h]).toEqual(size)
    }
  })

  test('guides on screen never reach the export: an image made mid-gesture equals the one made after it', async ({
    page,
  }) => {
    await withGarments(page, 'ex-clean')
    await openEditor(page)
    await pickAll(page, ['Red tee'])
    const b = await box(page)
    const at = await page.evaluate(() => {
      const ed = (
        window as never as {
          __editor: {
            nodeCenter(id: string): { x: number; y: number }
            view(): { x: number; y: number; scale: number }
          }
        }
      ).__editor
      return {
        c: ed.nodeCenter(document.querySelector('[data-layer-id]')!.getAttribute('data-layer-id')!),
        v: ed.view(),
      }
    })
    const sx = b.x + at.c.x
    const sy = b.y + at.c.y
    const tx = b.x + at.v.x + 400 * at.v.scale + 2
    const ty = b.y + at.v.y + 500 * at.v.scale + 2
    await touch(page, [{ type: 'down', id: 1, x: sx, y: sy }])
    for (const f of [0.5, 1])
      await touch(page, [{ type: 'move', id: 1, x: sx + (tx - sx) * f, y: sy + (ty - sy) * f }])
    expect(
      await page.evaluate(() =>
        (window as never as { __editor: { guidesVisible(): boolean } }).__editor.guidesVisible(),
      ),
    ).toBe(true)
    await prepare(page, 'PNG')
    const during = await bytesOf(await downloadNow(page))
    await touch(page, [{ type: 'up', id: 1, x: tx, y: ty }])
    expect(
      await page.evaluate(() =>
        (window as never as { __editor: { guidesVisible(): boolean } }).__editor.guidesVisible(),
      ),
    ).toBe(false)
    await prepare(page, 'PNG')
    const after = await bytesOf(await downloadNow(page))
    const hash = (x: Buffer) => createHash('sha256').update(x).digest('hex')
    expect(hash(during)).toBe(hash(after))
  })

  test('a prepared image goes stale when the composition changes; an empty outfit cannot be exported', async ({
    page,
  }) => {
    await withGarments(page, 'ex-stale')
    await openEditor(page)
    await expect(page.getByRole('button', { name: 'Prepare PNG' })).toBeDisabled()
    await pickAll(page, ['Red tee'])
    await prepare(page, 'PNG')
    await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Rotate right 15°' }).click()
    await expect(page.getByRole('button', { name: 'Download', exact: true })).toHaveCount(0)
  })
})

test.describe('native sharing', () => {
  const stub = (mode: 'ok' | 'refused' | 'dismissed') =>
    `(() => {
      window.__shared = []
      Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => {
        window.__shared.push({ name: d.files[0].name, type: d.files[0].type, size: d.files[0].size })
        if (${mode === 'refused'}) throw Object.assign(new Error('needs a user gesture'), { name: 'NotAllowedError' })
        if (${mode === 'dismissed'}) throw Object.assign(new Error('closed'), { name: 'AbortError' })
      } })
    })()`

  test('shares the prepared file from the click', async ({ page }) => {
    await page.addInitScript(stub('ok'))
    await withGarments(page, 'ex-share')
    await openEditor(page)
    await pickAll(page, ['Red tee'])
    await prepare(page, 'JPEG')
    await page.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(page.getByTestId('export').getByRole('status')).toContainText('Shared.')
    const shared = await page.evaluate(
      () => (window as never as { __shared: { name: string; type: string; size: number }[] }).__shared,
    )
    expect(shared).toHaveLength(1)
    expect(shared[0]).toMatchObject({ name: 'outfit.jpg', type: 'image/jpeg' })
    expect(shared[0]!.size).toBeGreaterThan(1000)
  })

  test('a refused share falls back to a download', async ({ page }) => {
    await page.addInitScript(stub('refused'))
    await withGarments(page, 'ex-refuse')
    await openEditor(page)
    await pickAll(page, ['Red tee'])
    await prepare(page, 'PNG')
    const [d] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Share', exact: true }).click(),
    ])
    expect(d.suggestedFilename()).toBe('outfit.png')
    await expect(page.getByTestId('export').getByRole('status')).toContainText('Downloaded.')
  })

  test('dismissing the share sheet is not an error and downloads nothing', async ({ page }) => {
    await page.addInitScript(stub('dismissed'))
    await withGarments(page, 'ex-dismiss')
    await openEditor(page)
    await pickAll(page, ['Red tee'])
    await prepare(page, 'PNG')
    let downloaded = false
    page.on('download', () => (downloaded = true))
    await page.getByRole('button', { name: 'Share', exact: true }).click()
    await expect
      .poll(() => page.evaluate(() => (window as never as { __shared: unknown[] }).__shared.length))
      .toBe(1)
    await page.waitForTimeout(300)
    expect(downloaded).toBe(false)
    await expect(page.getByTestId('export').getByRole('status')).not.toContainText('Downloaded')
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
})
