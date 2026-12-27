import { MAX_LAYERS, frameFor } from '@smart-wardrobe/domain'
import { FLAT, removeLayer, zoomAt, type ViewState } from '@smart-wardrobe/outfit-editor'
import { Button } from '@smart-wardrobe/ui'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import type { Item } from '../wardrobe/use-items'
import { useAssets } from './assets'
import { Canvas } from './Canvas'
import { ExportPanel } from './ExportPanel'
import { FrameControls } from './FrameControls'
import { Controls, MOVE_STEP, ROTATE_STEP, SCALE_STEP, type ControlActions } from './Controls'
import { LayersPanel } from './LayersPanel'
import { Picker } from './Picker'
import { PublishPanel } from './PublishPanel'
import { ShareLinks } from '../sharing'
import { SaveStatus } from './SaveStatus'
import { useDraft } from './use-draft'
import { useEditor } from './use-editor'
import { usePublish } from './use-publish'
import type { Start } from './outfit-load'
import { useExport } from './use-export'

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)

export function EditorScreen({ auth, start }: { auth: ActiveAuth; start: Start }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const ed = useEditor({ comp: start.comp, garments: start.garments })
  const draft = useDraft(auth.userId, start, ed.comp)
  const pub = usePublish(draft, ed.garments, start.hasPublished)
  const [picking, setPicking] = useState(false)
  const [notice, setNotice] = useState('')
  const [view, setView] = useState<ViewState>(FLAT)
  const stage = useRef<HTMLDivElement>(null)
  const ids = useMemo(() => ed.comp.items.map((p) => p.clothingId), [ed.comp.items])
  const { assets, failed } = useAssets(ed.garments, ids)
  const ex = useExport(ed.comp, ed.garments)
  const placed = useMemo(() => new Set(ids), [ids])

  const pick = (item: Item) => {
    const name = item.name ?? t('outfits.editor.unnamed')
    const r = ed.pick({ id: item.id, name: item.name, thumbKey: item.thumbKey, mainKey: item.mainKey })
    if (r === 'selected') setPicking(false)
    setNotice(r === 'added' ? t('outfits.editor.added', { name }) : '')
  }
  const box = () => {
    const el = stage.current
    return { w: el?.clientWidth ?? 320, h: el?.clientHeight ?? 400 }
  }
  const actions: ControlActions = {
    undo: ed.undo,
    redo: ed.redo,
    flip: () => ed.flip(ed.selected),
    rotate: (d) => ed.rotate(ed.selected, d),
    scale: (f) => ed.scale(ed.selected, f),
    nudge: (dx, dy) => ed.nudge(ed.selected, dx, dy),
    order: (o) => ed.order(ed.selected, o),
    remove: () => {
      ed.remove(ed.selected)
      stage.current?.focus() // the removed layer's button held focus
    },
    zoom: (f) => {
      const { w, h } = box()
      setView((v) => zoomAt(w, h, v, frameFor(ed.comp.aspectRatio), f, { x: w / 2, y: h / 2 }))
    },
    fit: () => setView(FLAT),
  }
  const onKey = (e: KeyboardEvent) => {
    if (typing(e.target) || picking) return
    const mod = e.metaKey || e.ctrlKey
    const big = e.shiftKey ? 5 : 1
    if (mod && e.key.toLowerCase() === 'z')
      return void (e.preventDefault(), e.shiftKey ? ed.redo() : ed.undo())
    if (mod && e.key.toLowerCase() === 'y') return void (e.preventDefault(), ed.redo())
    if (!ed.selected) return
    const handled = (f: () => void) => (e.preventDefault(), f())
    if (e.key === 'ArrowLeft') handled(() => ed.nudge(ed.selected, -MOVE_STEP * big, 0))
    else if (e.key === 'ArrowRight') handled(() => ed.nudge(ed.selected, MOVE_STEP * big, 0))
    else if (e.key === 'ArrowUp') handled(() => ed.nudge(ed.selected, 0, -MOVE_STEP * big))
    else if (e.key === 'ArrowDown') handled(() => ed.nudge(ed.selected, 0, MOVE_STEP * big))
    else if (e.key === 'Delete' || e.key === 'Backspace') handled(actions.remove)
    else if (e.key === '[') handled(() => ed.rotate(ed.selected, -ROTATE_STEP))
    else if (e.key === ']') handled(() => ed.rotate(ed.selected, ROTATE_STEP))
    else if (e.key === '+' || e.key === '=') handled(() => ed.scale(ed.selected, SCALE_STEP))
    else if (e.key === '-') handled(() => ed.scale(ed.selected, 1 / SCALE_STEP))
    else if (e.key === 'Escape') ed.select(null)
  }

  // Safari does not focus a button on click, so shortcuts cannot rely on focus being inside the editor: listen on the document.
  const keyRef = useRef(onKey)
  useEffect(() => {
    keyRef.current = onKey
  })
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e)
    document.addEventListener('keydown', h)
    return () => document.removeEventListener('keydown', h)
  }, [])

  return (
    <section aria-labelledby="ed-h" className="mx-auto flex max-w-5xl flex-col gap-3 p-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 id="ed-h" className="font-display text-2xl">
          {t(start.revision === 0 ? 'outfits.editor.title' : 'outfits.editor.titleEdit')}
        </h1>
        <Link to="/outfits" className="inline-flex min-h-11 items-center text-sm text-muted underline">
          {t('outfits.title')}
        </Link>
      </div>
      <SaveStatus
        state={draft.state}
        hasPublished={pub.published}
        onReload={async () => {
          const s = await draft.reload()
          if (s) ed.load(s.comp, s.garments)
          else await navigate({ to: '/outfits' })
        }}
        onCopy={async () => {
          const archived = new Set(
            ed.comp.items.filter((p) => ed.garments[p.clothingId]?.archived).map((p) => p.clothingId),
          )
          const id = await draft.saveAsCopy((d) => ({
            ...d,
            composition: [...archived].reduce((c, g) => removeLayer(c, g), d.composition),
          }))
          if (id) await navigate({ to: '/outfits/$id/edit', params: { id }, replace: true })
        }}
        onDiscard={async () => {
          if (await draft.discard()) await navigate({ to: '/outfits' })
        }}
      />
      <label className="flex flex-col gap-1 text-sm">
        {t('outfits.editor.name')}
        <input
          value={draft.meta.title ?? ''}
          maxLength={80}
          onChange={(e) => draft.setTitle(e.target.value)}
          className="min-h-11 rounded-card border border-line bg-bg px-3"
        />
      </label>
      <div className="flex flex-col gap-3 md:flex-row">
        <div ref={stage} className="h-[55dvh] min-h-72 flex-1" tabIndex={-1}>
          <Canvas
            comp={ed.comp}
            assets={assets}
            selected={ed.selected}
            view={view}
            onView={setView}
            onSelect={ed.select}
            onPreview={ed.preview}
            onEnd={ed.end}
            onCancel={ed.cancel}
            label={t('outfits.editor.canvas', { count: ed.comp.items.length })}
          />
        </div>
        <div className="flex flex-col gap-3 md:w-72">
          <div className="flex items-center justify-between gap-2">
            <Button variant="primary" onClick={() => setPicking(true)}>
              {t('outfits.editor.add')}
            </Button>
            <span className="text-sm text-muted" data-testid="layer-count">
              {t('outfits.editor.layerCount', { count: ed.comp.items.length, max: MAX_LAYERS })}
            </span>
          </div>
          <LayersPanel
            comp={ed.comp}
            garments={ed.garments}
            selected={ed.selected}
            failed={failed}
            onSelect={ed.select}
          />
        </div>
      </div>
      <FrameControls comp={ed.comp} onRatio={ed.ratio} onBackground={ed.background} />
      <Controls a={actions} hasSelection={!!ed.selected} canUndo={ed.canUndo} canRedo={ed.canRedo} />
      <PublishPanel
        state={pub.state}
        published={pub.published}
        canPublish={ed.comp.items.length > 0 && !!draft.meta.title?.trim()}
        onPublish={() => void pub.publish()}
      />
      <ShareLinks userId={auth.userId} outfitId={start.id} published={pub.published} />
      <ExportPanel ex={ex} empty={ed.comp.items.length === 0} />
      {!ed.selected && ed.comp.items.length ? (
        <p className="text-xs text-muted">{t('outfits.editor.noSelection')}</p>
      ) : null}
      {picking ? (
        <Picker
          open
          onClose={() => setPicking(false)}
          userId={auth.userId}
          placed={placed}
          count={ed.comp.items.length}
          onPick={pick}
          notice={notice}
        />
      ) : null}
    </section>
  )
}
