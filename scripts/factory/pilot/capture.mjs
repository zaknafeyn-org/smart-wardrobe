/**
 * Runs inside the sandbox against one checkout: builds the web app, serves it on loopback and
 * saves a picture of every fixed screen to /out. The app's service is answered from synthetic data.
 */
import { spawn, spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { answer, now, scenes, session } from './scenes.mjs'

const origin = 'http://127.0.0.1:4173'
const vite = 'node_modules/vite/bin/vite.js'
const env = {
  ...process.env,
  VITE_SUPABASE_URL: `${origin}/stub`,
  VITE_SUPABASE_PUBLISHABLE_KEY: 'synthetic',
}
const built = spawnSync(process.execPath, [vite, 'build', '--outDir', '/tmp/dist'], { env, stdio: 'inherit' })
if (built.status !== 0) process.exit(2)
const server = spawn(
  process.execPath,
  [vite, 'preview', '--outDir', '/tmp/dist', '--host', '127.0.0.1', '--port', '4173', '--strictPort'],
  { env, stdio: 'inherit' },
)

const { chromium } = createRequire(`${process.cwd()}/package.json`)('@playwright/test')
const until = Date.now() + 30_000
while (!(await fetch(origin).catch(() => null))?.ok) {
  if (Date.now() > until) process.exit(3)
  await new Promise((resolve) => setTimeout(resolve, 200))
}

const browser = await chromium.launch()
/** The picture once two in a row are identical, so late images or layout never look like a change. */
async function settled(page, { width, height }) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})))
  })
  let last
  for (let i = 0; i < 12; i++) {
    // Grow the window instead of stitching a full page, so fixed bars stay at the edge.
    const content = await page.evaluate(() => document.documentElement.scrollHeight)
    await page.setViewportSize({ width, height: Math.min(Math.max(content, height), 2400) })
    await page.waitForTimeout(250)
    const next = await page.screenshot({ animations: 'disabled' })
    if (last?.equals(next)) return next
    last = next
  }
  throw new Error('the screen never settled')
}

async function shoot(scene) {
  const context = await browser.newContext({
    viewport: scene.viewport,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(8_000)
    await page.clock.setFixedTime(now)
    // The sandbox has no network interface, so the browser would report itself offline.
    await page.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, 'onLine', { get: () => true, configurable: true }),
    )
    if (scene.account !== 'none') {
      await page.addInitScript(
        (value) => localStorage.setItem('sb-127-auth-token', value),
        JSON.stringify(session),
      )
    }
    await page.route('**/stub/**', async (route) => {
      const request = route.request()
      const body = request.postData()
      const reply = answer(new URL(request.url()).pathname, body && JSON.parse(body), scene.account)
      if (reply.image) return route.fulfill({ body: reply.image, contentType: 'image/png' })
      const single = request.headers().accept?.includes('pgrst.object')
      return route.fulfill({ json: single ? (reply.json[0] ?? null) : reply.json })
    })
    await page.goto(origin + scene.path)
    await page.getByRole('heading').first().waitFor()
    await page.waitForLoadState('networkidle')
    if (scene.click) {
      await page.getByRole('button', { name: scene.click, exact: true }).click()
      await page.waitForLoadState('networkidle')
    }
    writeFileSync(`/out/${scene.name}.png`, await settled(page, scene.viewport))
  } catch (error) {
    // A missing picture is reported by the coordinator; the other screens are still worth showing.
    console.error(`${scene.name}: ${error.message.split('\n')[0]}`)
  } finally {
    await context.close()
  }
}
const queue = [...scenes]
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (queue.length) await shoot(queue.shift())
  }),
)
await browser.close()
server.kill()
