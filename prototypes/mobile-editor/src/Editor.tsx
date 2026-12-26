import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Group, Image as KImage, Layer, Line, Rect, Stage } from 'react-konva'
import type Konva from 'konva'
import {
  History, LOGICAL, MAX_LAYERS, dragPlacement, drawSpec, fitView, pinchPlacement, toLogical,
  type AssetSize, type Composition, type Placement, type Pt, type View, addLayer, deserialize, serialize,
} from './serializer'
import { exportComposition, inspectAlpha } from './export'

export interface Asset extends AssetSize {
  id: string
  file: string
}
const PREVIEW_MAX = 512 // downsampled interactive surface; full-res decoded only at export

async function loadPreview(url: string): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(await (await fetch(url)).blob())
  const k = Math.min(1, PREVIEW_MAX / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bmp.width * k))
  c.height = Math.max(1, Math.round(bmp.height * k))
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return c
}

export interface EditorApi {
  assets: Asset[]
  load(comp: Composition): void
  get(): Composition
  serialize(): string
  addLayers(n: number): void
  undo(): void
  redo(): void
  historyDepth(): number
  select(id: string | null): void
  view(): View
  /** Konva node absolute center in CSS px (renderer truth, not the pure math). */
  nodeCenter(id: string): Pt | null
  nodeRotation(id: string): number | null
  exportPng(maxSide: number): Promise<{ stats: unknown; alpha: unknown }>
  exportJpeg(maxSide: number): Promise<{ stats: unknown; alpha: unknown }>
  ready: Promise<void>
  guidesVisible(): boolean
}
declare global {
  interface Window {
    editor?: EditorApi
  }
}

export function Editor({ assets }: { assets: Asset[] }) {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [comp, setComp] = useState<Composition>({ schemaVersion: 1, aspectRatio: '4:5', background: null, items: [] })
  const [selected, setSelected] = useState<string | null>(null)
  const [previews, setPreviews] = useState<Record<string, HTMLCanvasElement>>({})
  const [guides, setGuides] = useState(false)
  const [report, setReport] = useState('')
  const hist = useRef(new History(comp))
  const live = useRef(comp)
  const stageRef = useRef<Konva.Stage>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets])
  const view = useMemo(() => fitView(size.w, size.h - 150), [size])
  const viewRef = useRef(view)
  viewRef.current = view
  const readyRes = useRef<() => void>(() => {})
  const ready = useMemo(() => new Promise<void>((r) => (readyRes.current = r)), [])

  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  // visualViewport also changes on mobile browser chrome / rotation
  useEffect(() => {
    const vv = window.visualViewport
    const on = () => setSize({ w: Math.round(vv!.width), h: Math.round(vv!.height) })
    vv?.addEventListener('resize', on)
    return () => vv?.removeEventListener('resize', on)
  }, [])

  const setLive = useCallback((c: Composition) => {
    live.current = c
    setComp(c)
  }, [])
  const ensurePreviews = useCallback(
    async (c: Composition) => {
      for (const p of c.items) {
        if (previews[p.clothingId]) continue
        const a = byId.get(p.clothingId)
        if (!a) continue
        const cv = await loadPreview(`/fixtures/${a.file}`)
        setPreviews((s) => ({ ...s, [a.id]: cv }))
      }
    },
    [byId, previews],
  )
  useEffect(() => {
    void ensurePreviews(comp).then(() => readyRes.current())
  }, [comp, ensurePreviews])

  // ---- pointer gestures: one finger drag, two finger pinch/rotate, cancel restores ----
  const pointers = useRef(new Map<number, Pt>())
  const gesture = useRef<null | { id: string; start: Placement; startComp: Composition; p0: Map<number, Pt> }>(null)
  const logical = (e: PointerEvent | React.PointerEvent): Pt => {
    const r = wrapRef.current!.getBoundingClientRect()
    return toLogical(viewRef.current, e.clientX - r.left, e.clientY - r.top)
  }
  const hit = (e: React.PointerEvent): string | null => {
    const r = wrapRef.current!.getBoundingClientRect()
    const node = stageRef.current?.getIntersection({ x: e.clientX - r.left, y: e.clientY - r.top })
    return node?.getAttr('itemId') ?? null
  }
  const apply = (id: string, f: (p: Placement) => Placement) =>
    setLive({ ...live.current, items: live.current.items.map((i) => (i.clothingId === id ? f(i) : i)) })

  const onDown = (e: React.PointerEvent) => {
    try {
      ;(e.target as Element).setPointerCapture?.(e.pointerId)
    } catch {
      /* synthetic pointer ids (tests, benchmark) cannot be captured */
    }
    pointers.current.set(e.pointerId, logical(e))
    if (!gesture.current) {
      const id = hit(e) ?? (pointers.current.size === 2 ? selected : null)
      if (!id) return setSelected(null)
      setSelected(id)
      const start = live.current.items.find((i) => i.clothingId === id)!
      gesture.current = { id, start, startComp: live.current, p0: new Map(pointers.current) }
    } else if (pointers.current.size === 2) {
      // second finger: restart the baseline from the current state so there is no jump
      const g = gesture.current
      g.start = live.current.items.find((i) => i.clothingId === g.id)!
      g.p0 = new Map(pointers.current)
    }
  }
  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return
    pointers.current.set(e.pointerId, logical(e))
    const g = gesture.current
    const ids = [...g.p0.keys()]
    if (pointers.current.size >= 2 && ids.length >= 2) {
      const [i0, i1] = ids
      apply(g.id, () => pinchPlacement(g.start, g.p0.get(i0)!, g.p0.get(i1)!, pointers.current.get(i0)!, pointers.current.get(i1)!))
    } else {
      const i0 = ids[0]
      apply(g.id, () => dragPlacement(g.start, g.p0.get(i0)!, pointers.current.get(i0)!))
    }
    setGuides(true)
  }
  const finish = (e: React.PointerEvent, cancelled: boolean) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (!g) return
    if (cancelled) {
      // cancellation restores the starting state and records no history step
      setLive(g.startComp)
      gesture.current = null
      pointers.current.clear()
      setGuides(false)
    } else if (pointers.current.size === 0) {
      hist.current.commit(live.current) // exactly one step per gesture
      gesture.current = null
      setGuides(false)
    } else {
      // one finger lifted during pinch: continue as drag from the current state
      g.start = live.current.items.find((i) => i.clothingId === g.id)!
      g.p0 = new Map(pointers.current)
    }
  }

  const doUndo = () => setLive(hist.current.undo())
  const doRedo = () => setLive(hist.current.redo())
  const reset = (c: Composition) => {
    hist.current = new History(c)
    setLive(c)
  }

  useEffect(() => {
    const api: EditorApi = {
      assets,
      ready,
      load: (c) => reset(c),
      get: () => live.current,
      serialize: () => serialize(live.current),
      addLayers: (n) => {
        let c = live.current
        for (let i = 0; i < n; i++) {
          const a = assets[i]
          if (!a) break
          const col = i % 6, row = Math.floor(i / 6)
          c = addLayer(c, a.id, { centerX: 0.15 + col * 0.14, centerY: 0.12 + row * 0.18, width: 0.28, height: 0.2, rotation: (i * 13) % 90 })
        }
        reset(c)
      },
      undo: doUndo,
      redo: doRedo,
      historyDepth: () => hist.current.depth,
      select: setSelected,
      view: () => viewRef.current,
      nodeCenter: (id) => {
        const n = stageRef.current?.findOne(`#item-${id}`)
        return n ? n.getAbsolutePosition() : null
      },
      nodeRotation: (id) => stageRef.current?.findOne(`#item-${id}`)?.rotation() ?? null,
      exportPng: async (maxSide) => {
        const r = await exportComposition(live.current, (id) => `/fixtures/${byId.get(id)!.file}`, (id) => byId.get(id)!, { maxSide })
        return { stats: r.stats, alpha: r.blob ? await inspectAlpha(r.blob) : null }
      },
      exportJpeg: async (maxSide) => {
        const r = await exportComposition(live.current, (id) => `/fixtures/${byId.get(id)!.file}`, (id) => byId.get(id)!, { maxSide, type: 'image/jpeg', matte: '#ffffff' })
        return { stats: r.stats, alpha: r.blob ? await inspectAlpha(r.blob) : null }
      },
      guidesVisible: () => !!stageRef.current?.findOne('.guide'),
    }
    window.editor = api
    return () => {
      delete window.editor
    }
  })

  const runBenchmark = async () => {
    setReport('running…')
    const { runBenchmark: run } = await import('./benchmark')
    setReport(JSON.stringify(await run(window.editor!), null, 1))
  }

  const sorted = [...comp.items].sort((a, b) => a.zIndex - b.zIndex)
  return (
    <div>
      <div className="bar">
        <button onClick={() => window.editor!.addLayers(3)}>3 layers</button>
        <button onClick={() => window.editor!.addLayers(30)}>30 layers</button>
        <button onClick={doUndo}>Undo</button>
        <button onClick={doRedo}>Redo</button>
        <button onClick={runBenchmark}>Run benchmark</button>
        <span>{comp.items.length}/{MAX_LAYERS} layers</span>
      </div>
      <div
        ref={wrapRef}
        className="stage"
        style={{ width: size.w, height: size.h - 150, position: 'relative' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={(e) => finish(e, false)}
        onPointerCancel={(e) => finish(e, true)}
      >
        <Stage ref={stageRef} width={size.w} height={size.h - 150} listening>
          <Layer>
            <Rect x={view.x} y={view.y} width={LOGICAL.W * view.scale} height={LOGICAL.H * view.scale} fill="#fff" stroke="#bbb" />
            {sorted.map((p) => {
              const cv = previews[p.clothingId]
              const a = byId.get(p.clothingId)
              if (!cv || !a) return null
              const d = drawSpec(p, a, LOGICAL.W, LOGICAL.H)
              return (
                <KImage
                  key={p.clothingId}
                  id={`item-${p.clothingId}`}
                  itemId={p.clothingId}
                  image={cv}
                  x={view.x + d.cx * view.scale}
                  y={view.y + d.cy * view.scale}
                  width={d.drawW}
                  height={d.drawH}
                  offsetX={d.drawW / 2}
                  offsetY={d.drawH / 2}
                  rotation={d.rotationDeg}
                  scaleX={(d.flipX ? -1 : 1) * view.scale}
                  scaleY={view.scale}
                  perfectDrawEnabled={false}
                />
              )
            })}
          </Layer>
          <Layer listening={false}>
            {/* Editor-only chrome. Never reachable from the export path. */}
            {guides && <Line name="guide" points={[view.x + (LOGICAL.W * view.scale) / 2, view.y, view.x + (LOGICAL.W * view.scale) / 2, view.y + LOGICAL.H * view.scale]} stroke="#e0008a" dash={[6, 4]} />}
            {selected && (() => {
              const p = comp.items.find((i) => i.clothingId === selected)
              const a = p && byId.get(selected)
              if (!p || !a) return null
              const d = drawSpec(p, a, LOGICAL.W, LOGICAL.H)
              return (
                <Group x={view.x + d.cx * view.scale} y={view.y + d.cy * view.scale} rotation={d.rotationDeg}>
                  <Rect name="guide" x={(-d.drawW / 2) * view.scale} y={(-d.drawH / 2) * view.scale} width={d.drawW * view.scale} height={d.drawH * view.scale} stroke="#0a84ff" />
                </Group>
              )
            })()}
          </Layer>
        </Stage>
      </div>
      <pre data-testid="report">{report}</pre>
    </div>
  )
}
