import { expect, test } from '@playwright/test'
import { newMember, openWithItems } from './helpers'
import { NAMES, box, layer, openEditor, pickAll, rotation, touch, withGarments } from './editor-helpers'

test('composes three garments; undoing a rotation, by control and by a two-finger gesture, reverts it in one step', async ({
  page,
}) => {
  await withGarments(page, 'ed-compose')
  await openEditor(page)
  await pickAll(page, NAMES)
  await expect(page.getByTestId('layer-count')).toContainText('3 of 30')
  await expect(page.getByTestId('layers').getByRole('button')).toHaveCount(3)

  await layer(page, 'Green coat').click()
  await page.getByRole('button', { name: 'Rotate right 15°' }).click()
  await expect(rotation(page, 'Green coat')).toHaveText('15°')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(rotation(page, 'Green coat')).toHaveText('0°')
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect(rotation(page, 'Green coat')).toHaveText('15°')
  await page.getByRole('button', { name: 'Undo' }).click()

  // two fingers on the top layer, rotating a quarter turn in several moves: one undo step
  const b = await box(page)
  const cx = b.x + b.width / 2
  const cy = b.y + b.height / 2
  await touch(page, [
    { type: 'down', id: 1, x: cx - 20, y: cy },
    { type: 'down', id: 2, x: cx + 20, y: cy },
  ])
  for (const f of [0.25, 0.5, 0.75, 1]) {
    const a = (Math.PI / 2) * f
    await touch(page, [
      { type: 'move', id: 1, x: cx - 20 * Math.cos(a), y: cy - 20 * Math.sin(a) },
      { type: 'move', id: 2, x: cx + 20 * Math.cos(a), y: cy + 20 * Math.sin(a) },
    ])
  }
  await touch(page, [
    { type: 'up', id: 1, x: cx, y: cy - 20 },
    { type: 'up', id: 2, x: cx, y: cy + 20 },
  ])
  await expect(rotation(page, 'Green coat')).toHaveText('90°')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(rotation(page, 'Green coat')).toHaveText('0°')
  // and nothing else was left on the stack by the gesture
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByTestId('layer-count')).toContainText('2 of 30')
})

test('a cancelled gesture restores the layer and records no step', async ({ page }) => {
  await withGarments(page, 'ed-cancel')
  await openEditor(page)
  await pickAll(page, ['Red tee'])
  const b = await box(page)
  const cx = b.x + b.width / 2
  const cy = b.y + b.height / 2
  await touch(page, [
    { type: 'down', id: 1, x: cx - 20, y: cy },
    { type: 'down', id: 2, x: cx + 20, y: cy },
    { type: 'move', id: 1, x: cx, y: cy - 20 },
    { type: 'move', id: 2, x: cx, y: cy + 20 },
  ])
  await touch(page, [{ type: 'cancel', id: 1, x: cx, y: cy }])
  await expect(rotation(page, 'Red tee')).toHaveText('0°')
  await page.getByRole('button', { name: 'Undo' }).click() // undoes the add, not a phantom gesture
  await expect(page.getByTestId('layer-count')).toContainText('0 of 30')
})

test.describe('touch', () => {
  test.use({ hasTouch: true })
  test('tapping a garment that is already placed selects its layer instead of adding a second one', async ({
    page,
  }) => {
    await withGarments(page, 'ed-touch')
    await openEditor(page)
    await page.getByRole('button', { name: 'Add garment' }).tap()
    await page.getByRole('button', { name: 'Red tee', exact: true }).tap()
    await expect(page.getByTestId('layer-count')).toContainText('1 of 30')
    await page.getByRole('button', { name: 'Blue jeans', exact: true }).tap()
    await expect(page.getByTestId('layer-count')).toContainText('2 of 30')
    await expect(page.getByRole('button', { name: 'Red tee (Placed)' })).toBeVisible()
    await page.getByRole('button', { name: 'Red tee (Placed)' }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByTestId('layer-count')).toContainText('2 of 30')
    await expect(layer(page, 'Red tee')).toHaveAttribute('aria-pressed', 'true')
  })
})

test('layers keep center, rotation and stacking when the viewport changes size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await withGarments(page, 'ed-parity')
  await openEditor(page)
  await pickAll(page, NAMES)
  await layer(page, 'Red tee').click()
  await page.getByRole('button', { name: 'Rotate right 15°' }).click()
  await page.getByRole('button', { name: 'Bring to front' }).click()
  const order = () =>
    page
      .getByTestId('layers')
      .getByRole('button')
      .evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? '').replace(/ -?[0-9]+°$/, '')))
  const read = () =>
    page.evaluate(() => {
      const ed = (
        window as never as {
          __editor: {
            nodeCenter(id: string): { x: number; y: number } | null
            nodeRotation(id: string): number | null
            view(): { x: number; y: number; scale: number }
          }
        }
      ).__editor
      const v = ed.view()
      const out: Record<string, number[]> = {}
      for (const el of Array.from(document.querySelectorAll('[data-layer-id]'))) {
        const id = el.getAttribute('data-layer-id')!
        const c = ed.nodeCenter(id)
        if (c) out[id] = [(c.x - v.x) / (800 * v.scale), (c.y - v.y) / (1000 * v.scale), ed.nodeRotation(id)!]
      }
      return { out, frame: document.querySelector('[data-testid=canvas]')!.getAttribute('data-frame') }
    })
  const before = await read()
  const orderBefore = await order()
  expect(Object.keys(before.out)).toHaveLength(3)
  expect(orderBefore[0]).toBe('Select Red tee')
  expect(Object.values(before.out).some((c) => c[2] === 15)).toBe(true)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect.poll(async () => (await read()).frame).not.toBe(before.frame)
  const after = await read()
  for (const id of Object.keys(before.out)) {
    expect(after.out[id]![0]).toBeCloseTo(before.out[id]![0]!, 3)
    expect(after.out[id]![1]).toBeCloseTo(before.out[id]![1]!, 3)
    expect(after.out[id]![2]).toBe(before.out[id]![2])
  }
  expect(await order()).toEqual(orderBefore)
  const [, , w, h] = after.frame!.split(',').map(Number)
  expect(w! / h!).toBeCloseTo(0.8, 2) // still a 4:5 frame
})

test('keys do what the buttons do: nudge, rotate, remove, undo and redo', async ({ page }) => {
  await withGarments(page, 'ed-keys')
  await openEditor(page)
  await pickAll(page, ['Red tee', 'Blue jeans'])
  await layer(page, 'Red tee').click()
  await page.keyboard.press(']')
  await expect(rotation(page, 'Red tee')).toHaveText('15°')
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('layer-count')).toContainText('1 of 30')
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('layer-count')).toContainText('2 of 30')
  await expect(rotation(page, 'Red tee')).toHaveText('15°')
  await page.keyboard.press('Control+Shift+z')
  await expect(page.getByTestId('layer-count')).toContainText('1 of 30')
})

test('stacking order is controllable and shown top first', async ({ page }) => {
  await withGarments(page, 'ed-order')
  await openEditor(page)
  await pickAll(page, NAMES)
  const names = () =>
    page
      .getByTestId('layers')
      .getByRole('button')
      .evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? '').replace(/ -?[0-9]+°$/, '')))
  expect(await names()).toEqual(['Select Green coat', 'Select Blue jeans', 'Select Red tee'])
  await layer(page, 'Red tee').click()
  await page.getByRole('button', { name: 'Bring to front' }).click()
  expect(await names()).toEqual(['Select Red tee', 'Select Green coat', 'Select Blue jeans'])
  await page.getByRole('button', { name: 'Send to back' }).click()
  expect(await names()).toEqual(['Select Green coat', 'Select Blue jeans', 'Select Red tee'])
  await page.getByRole('button', { name: 'Undo' }).click()
  expect(await names()).toEqual(['Select Red tee', 'Select Green coat', 'Select Blue jeans'])
})

test('view gestures on empty canvas zoom and pan without touching a layer, and a tap deselects', async ({
  page,
}) => {
  await withGarments(page, 'ed-view')
  await openEditor(page)
  await pickAll(page, ['Red tee'])
  const b = await box(page)
  const read = () =>
    page.evaluate(() => {
      const ed = (
        window as never as {
          __editor: {
            nodeCenter(id: string): { x: number; y: number } | null
            view(): { x: number; y: number; scale: number }
          }
        }
      ).__editor
      const id = document.querySelector('[data-layer-id]')!.getAttribute('data-layer-id')!
      const v = ed.view()
      const c = ed.nodeCenter(id)!
      return { scale: v.scale, logical: [(c.x - v.x) / v.scale, (c.y - v.y) / v.scale] }
    })
  const before = await read()
  // empty corner of the canvas, away from the layer: two fingers move apart
  const ex = b.x + 30
  const ey = b.y + 30
  await touch(page, [
    { type: 'down', id: 1, x: ex, y: ey },
    { type: 'down', id: 2, x: ex + 20, y: ey },
  ])
  for (const d of [20, 40, 60]) await touch(page, [{ type: 'move', id: 2, x: ex + 20 + d, y: ey }])
  await touch(page, [
    { type: 'up', id: 1, x: ex, y: ey },
    { type: 'up', id: 2, x: ex + 80, y: ey },
  ])
  const zoomed = await read()
  expect(zoomed.scale).toBeGreaterThan(before.scale * 1.5)
  expect(zoomed.logical[0]).toBeCloseTo(before.logical[0]!, 3)
  expect(zoomed.logical[1]).toBeCloseTo(before.logical[1]!, 3)
  await expect(rotation(page, 'Red tee')).toHaveText('0°')
  // one finger on empty canvas pans a zoomed view
  const frame0 = await page.getByTestId('canvas').getAttribute('data-frame')
  await touch(page, [
    { type: 'down', id: 1, x: ex, y: ey },
    { type: 'move', id: 1, x: ex + 15, y: ey + 15 },
    { type: 'move', id: 1, x: ex + 40, y: ey + 40 },
    { type: 'up', id: 1, x: ex + 40, y: ey + 40 },
  ])
  expect(await page.getByTestId('canvas').getAttribute('data-frame')).not.toBe(frame0)
  await expect(layer(page, 'Red tee')).toHaveAttribute('aria-pressed', 'true') // panning does not deselect
  await page.getByRole('button', { name: 'Fit to screen' }).click()
  expect((await read()).scale).toBeCloseTo(before.scale, 3)
  // a tap on empty canvas deselects
  await touch(page, [
    { type: 'down', id: 1, x: ex, y: ey },
    { type: 'up', id: 1, x: ex, y: ey },
  ])
  await expect(layer(page, 'Red tee')).toHaveAttribute('aria-pressed', 'false')
})

test('dragging near the center shows a snapping guide that is gone when the gesture ends', async ({
  page,
}) => {
  await withGarments(page, 'ed-guide')
  await openEditor(page)
  await pickAll(page, ['Red tee'])
  const b = await box(page)
  const guides = () =>
    page.evaluate(() =>
      (window as never as { __editor: { guidesVisible(): boolean } }).__editor.guidesVisible(),
    )
  // the first layer sits off center (cascade); drag it close to the center line
  // the node exists once the garment image has decoded, which can lag the pick under load
  await expect
    .poll(() =>
      page.evaluate(() => {
        const ed = (window as never as { __editor: { nodeCenter(id: string): unknown } }).__editor
        return (
          ed.nodeCenter(document.querySelector('[data-layer-id]')!.getAttribute('data-layer-id')!) !== null
        )
      }),
    )
    .toBe(true)
  const at = await page.evaluate(() => {
    const ed = (
      window as never as {
        __editor: {
          nodeCenter(id: string): { x: number; y: number }
          view(): { x: number; y: number; scale: number }
        }
      }
    ).__editor
    const id = document.querySelector('[data-layer-id]')!.getAttribute('data-layer-id')!
    return { c: ed.nodeCenter(id), v: ed.view() }
  })
  const sx = b.x + at.c.x
  const sy = b.y + at.c.y
  const tx = b.x + at.v.x + 400 * at.v.scale + 3
  const ty = b.y + at.v.y + 500 * at.v.scale + 3
  await touch(page, [{ type: 'down', id: 1, x: sx, y: sy }])
  for (const f of [0.25, 0.5, 0.75, 1])
    await touch(page, [{ type: 'move', id: 1, x: sx + (tx - sx) * f, y: sy + (ty - sy) * f }])
  expect(await guides()).toBe(true)
  await touch(page, [{ type: 'up', id: 1, x: tx, y: ty }])
  expect(await guides()).toBe(false)
  // released 3 px past the center line, it sits exactly on it
  const after = await page.evaluate(() => {
    const ed = (
      window as never as {
        __editor: {
          nodeCenter(id: string): { x: number; y: number }
          view(): { x: number; y: number; scale: number }
        }
      }
    ).__editor
    const id = document.querySelector('[data-layer-id]')!.getAttribute('data-layer-id')!
    const c = ed.nodeCenter(id)
    const v = ed.view()
    return [(c.x - v.x) / v.scale, (c.y - v.y) / v.scale]
  })
  expect(after[0]).toBeCloseTo(400, 1)
  expect(after[1]).toBeCloseTo(500, 1)
})

test('the layer limit: thirty garments fit, the next is refused and nothing is added', async ({ page }) => {
  const who = await newMember('ed-limit')
  await openWithItems(page, who, 31, { batch: 50 })
  await openEditor(page)
  await page.getByRole('button', { name: 'Add garment' }).click()
  for (let i = 1; i <= 30; i++)
    await page.getByRole('button', { name: `Item ${String(i).padStart(3, '0')}`, exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'at most 30' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Item 031', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Item 001 (Placed)' })).toBeEnabled()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByTestId('layer-count')).toContainText('30 of 30')
})
