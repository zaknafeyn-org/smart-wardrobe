import { drawSpec, frameFor, type Composition, type Placement } from '@smart-wardrobe/domain'
import {
  FLAT,
  SNAP_PX,
  dragPlacement,
  isTap,
  modeOnDown,
  panBy,
  pinchPlacement,
  pinchView,
  snapPlacement,
  toLogical,
  viewOf,
  zoomAt,
  type Guide,
  type Mode,
  type Pt,
  type ViewState,
} from '@smart-wardrobe/outfit-editor'
import type Konva from 'konva'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Group, Image as KImage, Layer, Line, Rect, Stage } from 'react-konva'
import type { Asset } from './assets'

interface Gesture {
  mode: Exclude<Mode, 'idle'>
  id: string | null
  start: Placement | null
  startView: ViewState
  p0: Map<number, Pt>
  tapFrom: Pt
  moved: boolean
}

export interface CanvasApi {
  /** Renderer truth for tests: absolute node center in CSS px relative to the canvas. */
  nodeCenter(id: string): Pt | null
  nodeRotation(id: string): number | null
  guidesVisible(): boolean
  view(): { x: number; y: number; scale: number }
}
declare global {
  interface Window {
    __editor?: CanvasApi
  }
}

let checker: HTMLCanvasElement | null = null
/** The transparent-background checkerboard. A Konva fill only: it never reaches an export. */
function checkerboard(): HTMLCanvasElement {
  if (checker) return checker
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const g = c.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 16, 16)
  g.fillStyle = '#d9d9d9'
  g.fillRect(0, 0, 8, 8)
  g.fillRect(8, 8, 8, 8)
  checker = c
  return c
}

export function Canvas({
  comp,
  assets,
  selected,
  view: viewState,
  onView,
  onSelect,
  onPreview,
  onEnd,
  onCancel,
  label,
}: {
  comp: Composition
  assets: Record<string, Asset>
  selected: string | null
  view: ViewState
  onView: (v: ViewState) => void
  onSelect: (id: string | null) => void
  onPreview: (id: string, p: Placement) => void
  onEnd: () => void
  onCancel: () => void
  label: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const stage = useRef<Konva.Stage>(null)
  const [size, setSize] = useState({ w: 320, h: 400 })
  const [guides, setGuides] = useState<Guide[]>([])
  const frame = frameFor(comp.aspectRatio)
  const view = useMemo(() => viewOf(size.w, size.h, viewState, frame), [size, viewState, frame])

  // Latest values for pointer handlers, which run between renders.
  const latest = useRef({ comp, assets, view, viewState, size, frame })
  useEffect(() => {
    latest.current = { comp, assets, view, viewState, size, frame }
  })
  const pointers = useRef(new Map<number, Pt>())
  const gesture = useRef<Gesture | null>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const measure = () =>
      setSize({ w: Math.max(1, Math.round(el.clientWidth)), h: Math.max(1, Math.round(el.clientHeight)) })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = wrap.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const logical = (p: Pt): Pt => toLogical(latest.current.view, p.x, p.y)
  const placementOf = (id: string) => latest.current.comp.items.find((i) => i.clothingId === id) ?? null

  const down = (e: RPointerEvent) => {
    try {
      wrap.current?.setPointerCapture(e.pointerId)
    } catch {
      /* synthetic pointer ids (tests) cannot be captured */
    }
    const at = local(e)
    pointers.current.set(e.pointerId, at)
    const g = gesture.current
    if (!g) {
      const hit = (stage.current?.getIntersection(at)?.getAttr('itemId') as string | undefined) ?? null
      const mode = modeOnDown('idle', hit)
      if (mode === 'item' && hit) {
        onSelect(hit)
        gesture.current = {
          mode,
          id: hit,
          start: placementOf(hit),
          startView: latest.current.viewState,
          p0: new Map(pointers.current),
          tapFrom: at,
          moved: false,
        }
      } else {
        gesture.current = {
          mode: 'view',
          id: null,
          start: null,
          startView: latest.current.viewState,
          p0: new Map(pointers.current),
          tapFrom: at,
          moved: false,
        }
      }
    } else {
      // another finger joins the gesture that the first one started; restart the baseline so nothing jumps
      g.start = g.id ? placementOf(g.id) : null
      g.startView = latest.current.viewState
      g.p0 = new Map(pointers.current)
      g.moved = true
    }
  }

  const move = (e: RPointerEvent) => {
    const g = gesture.current
    if (!g || !pointers.current.has(e.pointerId)) return
    const at = local(e)
    pointers.current.set(e.pointerId, at)
    const { size: sz, frame: fr, assets: as, comp: cp, view: vw } = latest.current
    const ids = [...g.p0.keys()]
    const two = pointers.current.size >= 2 && ids.length >= 2
    if (!isTap(g.tapFrom, at)) g.moved = true
    if (g.mode === 'item' && g.id && g.start) {
      const p0 = (i: number) => logical(g.p0.get(ids[i]!)!)
      const p1 = (i: number) => logical(pointers.current.get(ids[i]!)!)
      if (two) {
        onPreview(g.id, pinchPlacement(g.start, p0(0), p0(1), p1(0), p1(1), fr))
        setGuides([])
      } else {
        const dragged = dragPlacement(g.start, p0(0), p1(0), fr)
        const asset = as[g.id]
        if (asset) {
          const others = cp.items
            .filter((p) => p.clothingId !== g.id && as[p.clothingId])
            .map((p) => ({ placement: p, asset: as[p.clothingId]! }))
          const snapped = snapPlacement(dragged, asset, others, fr, SNAP_PX / vw.scale)
          onPreview(g.id, snapped.placement)
          setGuides(snapped.guides)
        } else onPreview(g.id, dragged)
      }
    } else if (g.mode === 'view') {
      if (two) {
        onView(
          pinchView(
            sz.w,
            sz.h,
            g.startView,
            fr,
            g.p0.get(ids[0]!)!,
            g.p0.get(ids[1]!)!,
            pointers.current.get(ids[0]!)!,
            pointers.current.get(ids[1]!)!,
          ),
        )
      } else {
        const a0 = g.p0.get(ids[0]!)!
        onView(panBy(sz.w, sz.h, g.startView, fr, at.x - a0.x, at.y - a0.y))
      }
    }
  }

  const finish = (e: RPointerEvent, cancelled: boolean) => {
    if (!pointers.current.has(e.pointerId)) return
    const last = local(e)
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (!g) return
    if (cancelled) {
      if (g.mode === 'item') onCancel()
      else onView(g.startView)
      gesture.current = null
      pointers.current.clear()
      setGuides([])
    } else if (pointers.current.size === 0) {
      if (g.mode === 'item') onEnd()
      else if (!g.moved && isTap(g.tapFrom, last)) onSelect(null)
      gesture.current = null
      setGuides([])
    } else {
      // one finger lifted: carry on with the remaining one from the current state
      g.start = g.id ? placementOf(g.id) : null
      g.startView = latest.current.viewState
      g.p0 = new Map(pointers.current)
    }
  }

  const wheel = useCallback(
    (e: React.WheelEvent) => {
      const { size: sz, viewState: vs, frame: fr } = latest.current
      onView(zoomAt(sz.w, sz.h, vs, fr, Math.exp(-e.deltaY * 0.002), local(e)))
    },
    [onView],
  )

  useEffect(() => {
    if (!import.meta.env.DEV) return
    window.__editor = {
      nodeCenter: (id) => stage.current?.findOne(`#item-${id}`)?.getAbsolutePosition() ?? null,
      nodeRotation: (id) => stage.current?.findOne(`#item-${id}`)?.rotation() ?? null,
      guidesVisible: () => !!stage.current?.findOne('.guide'),
      view: () => latest.current.view,
    }
    return () => {
      delete window.__editor
    }
  }, [])

  const sorted = [...comp.items].sort((a, b) => a.zIndex - b.zIndex)
  const fw = frame.W * view.scale
  const fh = frame.H * view.scale
  const sel = selected ? comp.items.find((p) => p.clothingId === selected) : undefined
  const selAsset = selected ? assets[selected] : undefined
  const selDraw = sel && selAsset ? drawSpec(sel, selAsset, frame.W, frame.H) : null

  return (
    <div
      ref={wrap}
      role="img"
      aria-label={label}
      data-testid="canvas"
      data-frame={`${view.x.toFixed(1)},${view.y.toFixed(1)},${fw.toFixed(1)},${fh.toFixed(1)}`}
      className="relative size-full touch-none select-none overflow-hidden rounded-card border border-line bg-bg"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => finish(e, false)}
      onPointerCancel={(e) => finish(e, true)}
      onWheel={wheel}
      onDoubleClick={() => onView(FLAT)}
    >
      <Stage ref={stage} width={size.w} height={size.h}>
        <Layer>
          <Rect
            x={view.x}
            y={view.y}
            width={fw}
            height={fh}
            listening={false}
            fill={comp.background ?? undefined}
            {...(comp.background === null
              ? {
                  fillPatternImage: checkerboard() as unknown as HTMLImageElement,
                  fillPatternScale: { x: 1, y: 1 },
                }
              : {})}
          />
          <Group clipX={view.x} clipY={view.y} clipWidth={fw} clipHeight={fh}>
            {sorted.map((p) => {
              const a = assets[p.clothingId]
              if (!a) return null
              const d = drawSpec(p, a, frame.W, frame.H)
              return (
                <KImage
                  key={p.clothingId}
                  id={`item-${p.clothingId}`}
                  itemId={p.clothingId}
                  image={a.preview}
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
          </Group>
        </Layer>
        <Layer listening={false}>
          {/* Editor-only chrome. Never reachable from the export path. */}
          <Rect x={view.x} y={view.y} width={fw} height={fh} stroke="#9a9a9a" strokeWidth={1} />
          {guides.map((g) =>
            g.axis === 'x' ? (
              <Line
                key={`x${g.at}`}
                name="guide"
                points={[view.x + g.at * view.scale, view.y, view.x + g.at * view.scale, view.y + fh]}
                stroke="#e0008a"
                strokeWidth={1}
                dash={[6, 4]}
              />
            ) : (
              <Line
                key={`y${g.at}`}
                name="guide"
                points={[view.x, view.y + g.at * view.scale, view.x + fw, view.y + g.at * view.scale]}
                stroke="#e0008a"
                strokeWidth={1}
                dash={[6, 4]}
              />
            ),
          )}
          {sel && selDraw ? (
            <Group
              x={view.x + selDraw.cx * view.scale}
              y={view.y + selDraw.cy * view.scale}
              rotation={selDraw.rotationDeg}
            >
              <Rect
                name="selection"
                x={(-selDraw.drawW / 2) * view.scale}
                y={(-selDraw.drawH / 2) * view.scale}
                width={selDraw.drawW * view.scale}
                height={selDraw.drawH * view.scale}
                stroke="#0a84ff"
                strokeWidth={2}
              />
            </Group>
          ) : null}
        </Layer>
      </Stage>
    </div>
  )
}
