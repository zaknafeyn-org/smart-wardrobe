import { expect, test, type Page } from '@playwright/test'

// NOTE: emulated devices only. These are NOT physical-device evidence (see docs/PROGRESS.md).
const THREE = {
  schemaVersion: 1, aspectRatio: '4:5', background: null,
  items: [
    { clothingId: '00000000-0000-4000-8000-000000000001', centerX: 0.5, centerY: 0.43, width: 0.52, height: 0.4, rotation: 15, flipX: false, zIndex: 0 },
    { clothingId: '00000000-0000-4000-8000-000000000002', centerX: 0.3, centerY: 0.72, width: 0.4, height: 0.3, rotation: -42.5, flipX: true, zIndex: 1 },
    { clothingId: '00000000-0000-4000-8000-000000000003', centerX: 0.77, centerY: 0.2, width: 0.3, height: 0.3, rotation: 179, flipX: false, zIndex: 2 },
  ],
}
const open = async (page: Page) => {
  await page.goto('/')
  await page.waitForFunction(() => !!window.editor)
}
const load = async (page: Page, comp: unknown) => {
  await page.evaluate((c) => window.editor!.load(c as never), comp)
  await page.evaluate(() => window.editor!.ready)
  await page.waitForTimeout(300) // let react-konva commit nodes
}
/** Drive the real pointer handlers with synthetic PointerEvents (touch type). */
const fire = (page: Page, events: Array<[string, number, number, number]>) =>
  page.evaluate((evs) => {
    const el = document.querySelector('.stage')!
    const r = el.getBoundingClientRect()
    for (const [type, id, x, y] of evs)
      el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: r.left + x, clientY: r.top + y, bubbles: true, pointerType: 'touch' }))
  }, events)
const centers = (page: Page) =>
  page.evaluate(() => {
    const e = window.editor!
    const v = e.view()
    return e.get().items.map((p) => ({
      id: p.clothingId,
      node: e.nodeCenter(p.clothingId)!,
      rot: e.nodeRotation(p.clothingId)!,
      expected: { x: v.x + p.centerX * 800 * v.scale, y: v.y + p.centerY * 1000 * v.scale },
      expectedRot: p.rotation,
    }))
  })
const expectPortable = (cs: Awaited<ReturnType<typeof centers>>) => {
  for (const c of cs) {
    const drift = Math.hypot(c.node.x - c.expected.x, c.node.y - c.expected.y)
    expect(drift, `center drift ${c.id}`).toBeLessThanOrEqual(1)
    expect(((c.rot - c.expectedRot) % 360 + 360) % 360).toBeCloseTo(0, 6)
  }
}

test('portable frame: save at one viewport, reopen at another, rotations and order preserved', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await load(page, THREE)
  expectPortable(await centers(page))
  const saved = await page.evaluate(() => window.editor!.serialize())

  await page.setViewportSize({ width: 1440, height: 900 }) // live resize
  await page.waitForTimeout(300)
  expectPortable(await centers(page))

  await page.reload() // full reopen at a different viewport
  await page.waitForFunction(() => !!window.editor)
  await load(page, JSON.parse(saved))
  expectPortable(await centers(page))
  expect(await page.evaluate(() => window.editor!.serialize())).toBe(saved) // order + rotation byte-identical
})

test('gestures: drag, two-finger rotate undone in one step, cancel restores', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await load(page, THREE)
  const before = await page.evaluate(() => window.editor!.get())
  const c0 = (await centers(page))[0].node
  const stage = await page.evaluate(() => { const r = document.querySelector('.stage')!.getBoundingClientRect(); return { l: r.left, t: r.top } })
  const sx = c0.x, sy = c0.y // stage-local coordinates (Konva stage origin == wrapper origin)
  void stage

  // single-finger drag
  await fire(page, [['pointerdown', 1, sx, sy], ['pointermove', 1, sx + 30, sy + 20], ['pointermove', 1, sx + 40, sy + 30], ['pointerup', 1, sx + 40, sy + 30]])
  let now = await page.evaluate(() => window.editor!.get())
  expect(now.items[0].centerX).toBeGreaterThan(before.items[0].centerX)
  expect(await page.evaluate(() => window.editor!.historyDepth())).toBe(1)

  // two-finger rotation (quarter turn), then ONE undo reverts the whole gesture
  const c1 = (await centers(page))[0].node
  const a0 = [c1.x - 40, c1.y], b0 = [c1.x + 40, c1.y]
  const steps = [0, 30, 60, 90].map((deg) => {
    const t = (deg * Math.PI) / 180
    return [[c1.x - 40 * Math.cos(t), c1.y - 40 * Math.sin(t)], [c1.x + 40 * Math.cos(t), c1.y + 40 * Math.sin(t)]]
  })
  await fire(page, [['pointerdown', 1, a0[0], a0[1]], ['pointerdown', 2, b0[0], b0[1]]])
  for (const [a, b] of steps) await fire(page, [['pointermove', 1, a[0], a[1]], ['pointermove', 2, b[0], b[1]]])
  await fire(page, [['pointerup', 2, steps[3][1][0], steps[3][1][1]], ['pointerup', 1, steps[3][0][0], steps[3][0][1]]])
  const afterDrag = now.items[0].rotation
  now = await page.evaluate(() => window.editor!.get())
  expect(now.items[0].rotation).toBeCloseTo(afterDrag + 90, 3)
  expect(await page.evaluate(() => window.editor!.historyDepth())).toBe(2)
  await page.evaluate(() => window.editor!.undo())
  const undone = await page.evaluate(() => window.editor!.get())
  expect(undone.items[0].rotation).toBeCloseTo(afterDrag, 6) // one tap undoes the full 90°
  expect(await page.evaluate(() => window.editor!.historyDepth())).toBe(1)

  // pointer cancellation restores the start state and records nothing
  const snap = await page.evaluate(() => window.editor!.serialize())
  const c2 = (await centers(page))[1].node
  await fire(page, [['pointerdown', 1, c2.x, c2.y], ['pointermove', 1, c2.x + 80, c2.y + 60], ['pointercancel', 1, c2.x + 80, c2.y + 60]])
  expect(await page.evaluate(() => window.editor!.serialize())).toBe(snap)
  expect(await page.evaluate(() => window.editor!.historyDepth())).toBe(1)
})

test('export: transparent PNG keeps alpha, JPEG uses matte, no guides, 30 layers at 2048', async ({ page }) => {
  await open(page)
  await load(page, THREE)
  const clean = await page.evaluate(() => window.editor!.exportPng(2048))
  await page.evaluate((id) => window.editor!.select(id), THREE.items[0].clothingId)
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => window.editor!.guidesVisible())).toBe(true) // chrome exists on stage…
  const withSelection = await page.evaluate(() => window.editor!.exportPng(2048))
  expect(withSelection.alpha).toEqual(clean.alpha) // …but never in the export
  const a = clean.alpha as { corner: number[]; transparentRatio: number; width: number; height: number }
  expect(a.corner[3]).toBe(0)
  expect(a.transparentRatio).toBeGreaterThan(0.3)
  expect(Math.max(a.width, a.height)).toBe(2048)
  const jpg = (await page.evaluate(() => window.editor!.exportJpeg(1024))).alpha as { corner: number[] }
  expect(jpg.corner[3]).toBe(255)
  expect(jpg.corner.slice(0, 3).every((v) => v > 240)).toBe(true)

  await load(page, { schemaVersion: 1, aspectRatio: '4:5', background: null, items: [] })
  await page.evaluate(() => window.editor!.addLayers(30))
  await page.evaluate(() => window.editor!.ready)
  const big = await page.evaluate(() => window.editor!.exportPng(2048))
  console.log('EXPORT30', JSON.stringify(big.stats))
  expect((big.stats as { ok: boolean }).ok).toBe(true)
})

test('benchmark: scripted 3-layer drag frame times + 30-layer export (emulated, informational)', async ({ page }) => {
  await open(page)
  const rep = await page.evaluate(async () => {
    const mod = '/src/benchmark.ts'
    const { runBenchmark } = await import(/* @vite-ignore */ mod)
    return runBenchmark(window.editor!) as Promise<{ drag: unknown; export30x2048: { stats: unknown } }>
  })
  console.log('BENCH', test.info().project.name, JSON.stringify({ drag: rep.drag, ms: (rep.export30x2048.stats as { durationMs: number }).durationMs }))
  expect((rep.export30x2048.stats as { ok: boolean }).ok).toBe(true)
})
