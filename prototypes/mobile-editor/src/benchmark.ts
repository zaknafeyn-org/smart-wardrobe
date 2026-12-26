import type { EditorApi } from './Editor'

const pct = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN
}
const raf = () => new Promise<number>((r) => requestAnimationFrame(r))
const fire = (el: Element, type: string, id: number, x: number, y: number) =>
  el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: id === 1 }))

/** Scripted ordinary three-layer drag with a frame-time sample, then a 30-layer 2048px export. */
export async function runBenchmark(ed: EditorApi) {
  const stage = document.querySelector('.stage') as HTMLElement
  const r = stage.getBoundingClientRect()
  const device = {
    ua: navigator.userAgent,
    dpr: devicePixelRatio,
    viewport: [innerWidth, innerHeight],
    deviceMemoryGiB: (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? null,
    cores: navigator.hardwareConcurrency,
  }
  ed.load({ schemaVersion: 1, aspectRatio: '4:5', background: null, items: [] })
  ed.addLayers(3)
  await raf()
  await ed.ready
  const v = ed.view()
  let c = ed.nodeCenter(ed.assets[0].id)
  for (let i = 0; !c && i < 120; i++) {
    await raf()
    c = ed.nodeCenter(ed.assets[0].id)
  }
  if (!c) throw new Error('layer node never rendered')
  const x0 = r.left + c.x, y0 = r.top + c.y
  const frames: number[] = []
  let last = await raf()
  fire(stage, 'pointerdown', 1, x0, y0)
  for (let i = 1; i <= 120; i++) {
    fire(stage, 'pointermove', 1, x0 + Math.sin(i / 10) * 0.2 * LOGICAL_W(v), y0 + i * 1.5)
    const now = await raf()
    frames.push(now - last)
    last = now
  }
  fire(stage, 'pointerup', 1, x0, y0)
  const drag = { samples: frames.length, p50Ms: pct(frames, 0.5), p95Ms: pct(frames, 0.95), maxMs: Math.max(...frames), target: 'p95 <= 33 ms' }
  ed.load({ schemaVersion: 1, aspectRatio: '4:5', background: null, items: [] })
  ed.addLayers(30)
  await raf()
  const exp = await ed.exportPng(2048)
  return { device, drag, export30x2048: exp }
}
const LOGICAL_W = (v: { scale: number }) => 800 * v.scale
