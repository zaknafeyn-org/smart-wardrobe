import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { makePng, newMember, signIn, userId, withDb } from './helpers'

const MODEL_FILE = new URL('../public/models/u2netp.onnx', import.meta.url).pathname
const KEY = 'sw.experiment.localCutout'

/** A photo the colour method cannot separate (a noisy backdrop) with one clear, saturated garment-like object. */
const objectOnNoise = () => {
  let s = 7
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) & 255) / 255
  return makePng(240, 300, (x, y) => {
    const dx = (x - 120) / 70
    const dy = (y - 150) / 105
    if (dx * dx + dy * dy < 1) return [190 + Math.round(rnd() * 20), 30, 40, 255]
    const n = 90 + Math.round(rnd() * 110)
    return [n, 255 - n, 120 + Math.round(rnd() * 80), 255]
  })
}
const alphaAt = (img: Locator, fx: number, fy: number) =>
  img.evaluate(
    async (el, [x, y]) => {
      const i = el as HTMLImageElement
      if (
        !(await i.decode().then(
          () => true,
          () => false,
        ))
      )
        return -1
      const c = document.createElement('canvas')
      c.width = i.naturalWidth
      c.height = i.naturalHeight
      c.getContext('2d')!.drawImage(i, 0, 0)
      return c.getContext('2d')!.getImageData(Math.floor(c.width * x!), Math.floor(c.height * y!), 1, 1)
        .data[3]!
    },
    [fx, fy],
  )
const pick = (page: Page) =>
  page
    .getByTestId('file-input')
    .setInputFiles({ name: 'noisy.png', mimeType: 'image/png', buffer: objectOnNoise() })
async function start(page: Page, tag: string, flag: boolean) {
  const who = await newMember(tag)
  if (flag) await page.addInitScript((k) => localStorage.setItem(k, 'on'), KEY)
  await signIn(page, who)
  await expect(page.getByTestId('tabbar')).toBeVisible()
  await page.goto('/clothes/new')
  return { owner: await userId(who.email) }
}
async function scan(page: Page, where: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(
    bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`),
    where,
  ).toEqual([])
}
const experimentRequest = (url: string) => /\.onnx|ort-wasm|local-cutout|onnxruntime/i.test(url)
const choice = (page: Page) => page.getByTestId('background-choice')

test.describe('with the flag off', () => {
  test('nothing of the experiment is requested and nothing is offered', async ({ page }) => {
    test.setTimeout(90_000)
    const seen: string[] = []
    // context level, so requests made by a service worker (its install) are seen too
    page.context().on('request', (r) => seen.push(r.url()))
    await start(page, 'lc-off', false)
    await pick(page)
    await expect(choice(page)).toHaveAttribute('data-background', 'unavailable')
    await expect(page.getByTestId('smart-cutout')).toHaveCount(0)
    await page.waitForTimeout(1500)
    await page.goto('/clothes')
    if (test.info().project.name === 'pwa') {
      // the installed worker has finished: it must not have stored any part of the experiment
      await page.evaluate(() => navigator.serviceWorker.ready)
      await page.waitForTimeout(1500)
      const cached = await page.evaluate(async () => {
        const out: string[] = []
        for (const k of await caches.keys())
          for (const r of await (await caches.open(k)).keys()) out.push(r.url)
        return out
      })
      expect(cached.length).toBeGreaterThan(5) // the shell is there ...
      expect(cached.filter(experimentRequest)).toEqual([]) // ... and none of the experiment
    }
    expect(seen.filter(experimentRequest)).toEqual([])
  })
})

test.describe('with the flag on', () => {
  test.skip(!existsSync(MODEL_FILE), 'run `node scripts/models/fetch-model.mjs` first')

  test('it is offered only when the colour method fails, runs on the device, previews, and stores the cut', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000)
    const { owner } = await start(page, 'lc-on', true)
    const origin = new URL(page.url()).origin
    await pick(page)
    await expect(choice(page)).toHaveAttribute('data-background', 'unavailable')
    await expect(page.getByTestId('smart-cutout')).toBeVisible()
    await scan(page, 'smart cutout offer')

    const requests: { url: string; method: string; body: number }[] = []
    page.on('request', (r) =>
      requests.push({ url: r.url(), method: r.method(), body: r.postDataBuffer()?.length ?? 0 }),
    )
    let bytes = 0
    page.on('requestfinished', async (r) => {
      if (experimentRequest(r.url())) bytes += (await r.sizes()).responseBodySize
    })
    const t0 = Date.now()
    await page.getByRole('button', { name: 'Try the smart cutout on this device' }).click()
    await expect(choice(page)).toHaveAttribute('data-background', 'removed', { timeout: 120_000 })
    const took = Date.now() - t0
    // the preview shows the original beside the result; the wall is gone, the object stays
    const result = page.getByTestId('cutout-result')
    await expect(result).toBeVisible()
    await scan(page, 'smart cutout preview')
    expect(await alphaAt(result, 0.04, 0.04)).toBe(0)
    expect(await alphaAt(result, 0.5, 0.5)).toBe(255)
    // nothing left the device: the experiment fetched only from this origin, and no request carried a body
    // (blob: and data: URLs are pictures held in this page, not network requests)
    const during = requests.filter(
      (r) => !/^(blob|data):/.test(r.url) && (r.method !== 'GET' || r.body > 0 || !r.url.startsWith(origin)),
    )
    expect(during.filter((r) => !/\/rest\/v1\/|\/auth\/v1\//.test(r.url))).toEqual([])
    expect(requests.some((r) => /u2netp\.onnx$/.test(r.url))).toBe(true)
    testInfo.annotations.push({
      type: 'measured',
      description: `${testInfo.project.name}: experiment download ${bytes} bytes on the wire, offer to preview ${took} ms on this machine`,
    })
    // undo keeps the photo as it is; the same photo can then be uploaded
    await page.getByRole('button', { name: 'Undo: keep the background' }).click()
    await expect(choice(page)).toHaveAttribute('data-background', 'present')
    await page.getByRole('button', { name: 'Remove the background' }).click()
    await expect(choice(page)).toHaveAttribute('data-background', 'unavailable') // colour method again, offer returns
    await page.getByRole('button', { name: 'Try the smart cutout on this device' }).click()
    await expect(choice(page)).toHaveAttribute('data-background', 'removed', { timeout: 120_000 })
    await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Tops' })
    await page.getByRole('button', { name: 'Upload', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Item added' })).toBeVisible({ timeout: 60_000 })
    const a = await withDb(
      async (db) =>
        (await db.query('select has_alpha from public.image_assets where owner = $1', [owner])).rows,
    )
    expect(a).toEqual([{ has_alpha: true }])
  })

  test('cancelling stops the work and keeps the original, which still uploads as it is', async ({ page }) => {
    test.setTimeout(120_000)
    const { owner } = await start(page, 'lc-cancel', true)
    await pick(page)
    await expect(page.getByTestId('smart-cutout')).toBeVisible()
    await page.getByRole('button', { name: 'Try the smart cutout on this device' }).click()
    await expect(page.getByTestId('smart-cutout')).toHaveAttribute('data-state', 'working')
    await page.getByRole('button', { name: 'Cancel and keep the photo as it is' }).click()
    await expect(page.getByTestId('smart-cutout')).toHaveAttribute('data-state', 'idle')
    await page.waitForTimeout(3000) // a cancelled run must not come back and change the picture
    await expect(choice(page)).toHaveAttribute('data-background', 'unavailable')
    await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Tops' })
    await page.getByRole('button', { name: 'Upload', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Item added' })).toBeVisible({ timeout: 60_000 })
    const a = await withDb(
      async (db) =>
        (await db.query('select has_alpha from public.image_assets where owner = $1', [owner])).rows,
    )
    expect(a).toEqual([{ has_alpha: false }])
  })

  test('a missing model, or one that does not match its digest, leaves the original and says so', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await start(page, 'lc-bad', true)
    await pick(page)
    await expect(page.getByTestId('smart-cutout')).toBeVisible()
    await page.route('**/models/u2netp.onnx', (r) => r.fulfill({ status: 404, body: 'nope' }))
    await page.getByRole('button', { name: 'Try the smart cutout on this device' }).click()
    await expect(page.getByTestId('smart-error')).toContainText('not available', { timeout: 60_000 })
    await scan(page, 'smart cutout failure message')
    await expect(choice(page)).toHaveAttribute('data-background', 'unavailable')
    // wrong bytes under the right name: refused before any use
    await page.unroute('**/models/u2netp.onnx')
    await page.route('**/models/u2netp.onnx', (r) =>
      r.fulfill({ status: 200, contentType: 'application/octet-stream', body: Buffer.from('not the model') }),
    )
    await page.getByRole('button', { name: 'Try the smart cutout on this device' }).click()
    await expect(page.getByTestId('smart-error')).toContainText('checksum', { timeout: 60_000 })
    await expect(choice(page)).toHaveAttribute('data-background', 'unavailable')
  })
})
