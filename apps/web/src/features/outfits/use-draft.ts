import { discardDraft, saveDraft, type OutfitMeta } from '@smart-wardrobe/database'
import type { Composition } from '@smart-wardrobe/domain'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getClient } from '../../shared/supabase'
import { DraftSync, type DraftDoc, type SyncState } from './draft-sync'
import { loadStart, type Start } from './outfit-load'

/**
 * Autosave for the outfit open in the editor. The first edit after opening saves; merely opening saves nothing.
 * Saves go out one at a time, are retried with the same operation, and never overwrite a newer server version.
 */
export function useDraft(userId: string, start: Start, comp: Composition) {
  const qc = useQueryClient()
  const [meta, setMeta] = useState<OutfitMeta>(start.meta)
  const [state, setState] = useState<SyncState>({ status: 'clean', id: start.id, revision: start.revision })
  const [sync] = useState(
    () =>
      new DraftSync({
        id: start.id,
        revision: start.revision,
        save: (r) =>
          saveDraft(getClient(), {
            id: r.id,
            op: r.op,
            expected: r.expected,
            composition: r.doc.composition,
            meta: r.doc.meta,
          }),
        onState: setState,
        newKey: () => crypto.randomUUID(),
      }),
  )
  const baseline = useRef<{ comp: Composition; meta: OutfitMeta }>({ comp: start.comp, meta: start.meta })
  const mounted = useRef(false)
  const latest = useRef({ comp, meta })
  useEffect(() => {
    latest.current = { comp, meta }
  })

  useEffect(() => {
    if (comp === baseline.current.comp && meta === baseline.current.meta) return
    sync.change({ composition: comp, meta })
  }, [comp, meta, sync])

  useEffect(() => {
    mounted.current = true
    sync.revive()
    const hide = () => {
      if (document.visibilityState === 'hidden') void sync.flush()
    }
    const leave = (e: BeforeUnloadEvent) => {
      if (sync.pending) e.preventDefault() // the browser asks before discarding unsaved work
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', hide)
    window.addEventListener('beforeunload', leave)
    return () => {
      mounted.current = false
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('beforeunload', leave)
      // Leaving the screen saves what is pending, then stops. A remount (development double effect) revives it first.
      void sync.flush().then(() => {
        void qc.invalidateQueries({ queryKey: ['outfits', userId] }) // the grid must not show a copy older than this save
        if (!mounted.current) sync.dispose()
      })
    }
  }, [sync, qc, userId])

  const lastRev = useRef(start.revision)
  useEffect(() => {
    if (state.status === 'clean' && state.revision !== lastRev.current) {
      lastRev.current = state.revision
      void qc.invalidateQueries({ queryKey: ['outfits', userId] })
    }
  }, [state, qc, userId])

  /** Take the server's version and drop local edits (the member chose "reload"). Null when the outfit is gone. */
  const reload = useCallback(async (): Promise<Start | null> => {
    const s = await loadStart(getClient(), state.id)
    if (!s) return null
    baseline.current = { comp: s.comp, meta: s.meta }
    setMeta(s.meta)
    sync.adopt(s.revision, null)
    return s
  }, [state.id, sync])

  /** Save the work as a separate outfit. Resolves to the new id once stored, or null when it could not be. */
  const saveAsCopy = useCallback(
    async (adapt?: (d: DraftDoc) => DraftDoc): Promise<string | null> => {
      await sync.fork(crypto.randomUUID(), adapt)
      return sync.state.status === 'clean' ? sync.state.id : null
    },
    [sync],
  )

  /** Drop the unpublished work. A draft-only outfit disappears. Resolves true when it is gone, false when it changed elsewhere. */
  const discard = useCallback(async (): Promise<boolean> => {
    await sync.flush()
    const s = sync.state
    if (s.revision === 0) return true // never stored
    try {
      await discardDraft(getClient(), s.id, s.revision)
      return true
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code === 'not_found') return true
      if (code === 'stale') return false
      throw e
    } finally {
      void qc.invalidateQueries({ queryKey: ['outfits', userId] })
    }
  }, [sync, qc, userId])

  /** Saves anything pending, then says what is stored. Null when something is still unsaved (conflict, refusal, offline). */
  const settle = useCallback(async (): Promise<{
    id: string
    revision: number
    comp: Composition
    meta: OutfitMeta
  } | null> => {
    await sync.flush()
    const s = sync.state
    if (s.status !== 'clean' || s.revision < 1 || sync.pending) return null
    return { id: s.id, revision: s.revision, comp: latest.current.comp, meta: latest.current.meta }
  }, [sync])

  /** The draft became the publication at `revision`. Edits made while publishing become the next draft. */
  const afterPublish = useCallback(
    (revision: number, at: { comp: Composition; meta: OutfitMeta }) => {
      sync.adopt(revision, null)
      const now = latest.current
      if (now.comp !== at.comp || now.meta !== at.meta) sync.change({ composition: now.comp, meta: now.meta })
      void qc.invalidateQueries({ queryKey: ['outfits', userId] })
      // garment use counts and filters read publications, and the clothes list is cached until told otherwise
      void qc.invalidateQueries({ queryKey: ['items', userId] })
    },
    [sync, qc, userId],
  )

  return {
    state,
    /** What the sync knows right now, for code that must not read a render-time snapshot. */
    current: useCallback(() => sync.state, [sync]),
    settle,
    afterPublish,
    meta,
    setTitle: useCallback((title: string) => setMeta((m) => ({ ...m, title: title || null })), []),
    reload,
    saveAsCopy,
    discard,
  }
}
