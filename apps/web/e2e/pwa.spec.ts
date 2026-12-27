import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { NAMES, openEditor, pickAll, withGarments } from './editor-helpers'
import { newMember, openWithItems, signIn } from './helpers'

// Runs against the BUILT bundle served by `vite preview` (see the `pwa` project): the dev server never registers a worker.

async function controlled(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload() // a first visit is not controlled until it reloads
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
}

test('the manifest and icons make the app installable', async ({ page }) => {
  await page.goto('/')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const m = await (await page.request.get(href!)).json()
  expect(m).toMatchObject({
    name: 'Smart Wardrobe',
    display: 'standalone',
    start_url: '/clothes',
    scope: '/',
  })
  const purposes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`)
  expect(purposes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']))
  for (const i of m.icons) expect((await page.request.get(i.src)).headers()['content-type']).toBe('image/png')
  expect((await page.request.get('/icons/apple-touch-icon.png')).status()).toBe(200)
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/)
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1)
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2)

  const cdp = await page.context().newCDPSession(page)
  await controlled(page)
  const { installabilityErrors } = (await cdp.send('Page.getInstallabilityErrors')) as {
    installabilityErrors: { errorId: string }[]
  }
  expect(installabilityErrors.map((e) => e.errorId)).toEqual([])
})

test('the worker precaches the shell only and keeps private data out of every cache', async ({ page }) => {
  test.setTimeout(90_000)
  const me = await newMember('pwa-cache')
  await controlled(page)
  await openWithItems(page, me, 3)
  await page.goto('/clothes')
  await expect(page.getByRole('navigation')).toBeVisible()
  const cached = await page.evaluate(async () => {
    const out: string[] = []
    for (const name of await caches.keys())
      for (const r of await (await caches.open(name)).keys()) out.push(r.url)
    return out
  })
  expect(cached.length).toBeGreaterThan(5)
  expect(cached.some((u) => new URL(u).pathname === '/index.html')).toBe(true)
  expect(cached.some((u) => new URL(u).pathname.endsWith('.wasm'))).toBe(true) // the image codec is part of the shell
  expect(cached.every((u) => new URL(u).origin === 'http://localhost:5175')).toBe(true) // nothing from the data or storage services
  expect(cached.filter((u) => /54321|supabase|\/rest\/|\/storage\/|\/functions\/|\/auth\//.test(u))).toEqual(
    [],
  )
})

test('offline, a reload opens the app shell with the offline notice, and nothing private appears', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000)
  const me = await newMember('pwa-offline')
  await controlled(page)
  await signIn(page, me)
  await page.getByRole('navigation').waitFor()
  await context.setOffline(true)
  await expect(page.getByTestId('offline-notice')).toBeVisible()
  await page.reload()
  await expect(page.locator('#root')).not.toBeEmpty() // the shell came from the worker
  await expect(page.getByTestId('offline-notice')).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByTestId('offline-notice')).toHaveCount(0)
})

test('a new version waits behind a notice and never reloads the editor under unsaved work', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await withGarments(page, 'pwa-update')
  await openEditor(page)
  await pickAll(page, [NAMES[0]!])
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-status', 'clean', { timeout: 15_000 })
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await page.getByRole('textbox', { name: 'Name' }).fill('Unsaved words')
  await page.evaluate(() => ((window as unknown as { __marker: number }).__marker = 1))

  const sw = new URL('../dist-e2e/sw.js', import.meta.url)
  const original = readFileSync(sw)
  try {
    appendFileSync(sw, `\n// a newer build ${Date.now()}\n`) // a different worker file is a new version
    await page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())!.update()))
    await expect(page.getByTestId('update-notice')).toBeVisible({ timeout: 30_000 })
    // the page was not reloaded and nothing typed was lost
    expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(1)
    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Unsaved words')
  } finally {
    writeFileSync(sw, original)
  }
})
