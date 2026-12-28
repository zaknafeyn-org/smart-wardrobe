import {
  countAssetsWithSourceHash,
  suggestForCategory,
  updateItem,
  uploadItemImage,
  UploadFailure,
} from '@smart-wardrobe/database'
import { NO_OPS, processInWorker, type EditOps, type Prepared } from '@smart-wardrobe/image-processing'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getClient } from '../../shared/supabase'
import {
  effective,
  exhausted,
  markDuplicates,
  newRow,
  nextToUpload,
  pauseSeconds,
  retryFailed,
  room,
  stopsBatch,
  update,
  type Defaults,
  type Row,
} from './review-queue'
import type { LocalFailure, UploadError } from './use-upload'

const bytesUrl = (b: Uint8Array) =>
  URL.createObjectURL(new Blob([b as Uint8Array<ArrayBuffer>], { type: 'image/webp' }))
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true })
  })

/** The owner's most used tags and brands in a category, for one-tap suggestions. */
export function useSuggestions(userId: string, categoryId: string) {
  return useQuery({
    queryKey: ['suggest', userId, categoryId],
    queryFn: () => suggestForCategory(getClient(), categoryId),
    enabled: !!categoryId,
    staleTime: 60_000,
  })
}

/**
 * Several photos at once. Files are prepared one at a time, duplicates are flagged against the owner's images and the
 * batch, and uploads go out one at a time. A rate-limited row pauses and retries with the same operation key.
 */
export function useReview(userId: string, defaults: Defaults) {
  const [rows, setRows] = useState<Row[]>([])
  const [running, setRunning] = useState(false)
  const [countdown, setCountdown] = useState<number | null>(null)
  const [stopped, setStopped] = useState<UploadError | null>(null)
  const qc = useQueryClient()
  const prepared = useRef(new Map<string, Prepared>())
  const files = useRef(new Map<string, File>()) // kept while the row exists so the background choice can be changed
  const ops = useRef(new Map<string, EditOps>()) // each row keeps its own cut settings
  const existing = useRef<Record<string, number>>({})
  const abort = useRef(new AbortController())
  // The upload loop runs across many awaits, so it reads rows from a ref that every change updates synchronously.
  const rowsRef = useRef<Row[]>([])
  const defaultsRef = useRef(defaults)
  useEffect(() => {
    defaultsRef.current = defaults
  })
  const commit = useCallback((f: (rs: Row[]) => Row[]) => {
    rowsRef.current = f(rowsRef.current)
    setRows(rowsRef.current)
  }, [])
  const chain = useRef<Promise<void>>(Promise.resolve())
  const seq = useRef(0)

  useEffect(() => {
    const ctl = abort.current
    const all = rowsRef
    return () => {
      ctl.abort()
      all.current.forEach((r) => {
        if (r.previewUrl) URL.revokeObjectURL(r.previewUrl)
        if (r.originalUrl) URL.revokeObjectURL(r.originalUrl)
      })
    }
  }, [])

  const patch = useCallback((id: string, p: Partial<Row>) => commit((rs) => update(rs, id, p)), [commit])
  const recompute = useCallback(() => commit((rs) => markDuplicates(rs, existing.current)), [commit])

  const addFiles = useCallback(
    (chosen: File[]) => {
      const take = chosen.slice(0, room(rowsRef.current))
      const added = take.map((f) => ({ id: `row-${++seq.current}`, file: f }))
      for (const a of added) files.current.set(a.id, a.file)
      commit((rs) => [...rs, ...added.map((a) => newRow(a.id, a.file.name))])
      // decode and encode strictly one after another: bounded memory, no flood of worker jobs
      for (const { id, file } of added) {
        chain.current = chain.current.then(async () => {
          if (abort.current.signal.aborted) return
          try {
            // Background removal is offered automatically; each row can undo it and still upload the photo as it is.
            const first = { ...NO_OPS, cutout: true }
            const out = await processInWorker(file, first)
            ops.current.set(id, first)
            prepared.current.set(id, out.prepared)
            const hash = out.prepared.sourceHash
            if (!(hash in existing.current))
              existing.current[hash] = await countAssetsWithSourceHash(getClient(), hash).catch(() => 0)
            patch(id, {
              status: 'ready',
              sourceHash: hash,
              opKey: crypto.randomUUID(),
              previewUrl: bytesUrl(out.prepared.thumb.bytes),
              background: out.prepared.background,
              originalUrl: out.prepared.originalPreview ? bytesUrl(out.prepared.originalPreview) : null,
              tolerance: out.prepared.tolerance,
              auto: out.prepared.autoTolerance,
            })
          } catch (e) {
            patch(id, { status: 'failed', error: (e as { code?: LocalFailure }).code ?? 'undecodable' })
          }
          recompute()
        })
      }
    },
    [commit, patch, recompute],
  )

  /** Re-prepares one row with new cut settings (background kept or removed, tolerance, enclosed areas). A different payload gets a new operation key. */
  const edit = useCallback(
    (id: string, change: Partial<EditOps>) => {
      const file = files.current.get(id)
      const status = rowsRef.current.find((r) => r.id === id)?.status
      if (!file || (status !== 'ready' && status !== 'processing')) return
      patch(id, { status: 'processing' })
      chain.current = chain.current.then(async () => {
        if (abort.current.signal.aborted) return
        // computed here, after earlier edits of this row finished, so back-to-back edits keep each other's fields
        const next = { ...(ops.current.get(id) ?? { ...NO_OPS, cutout: true }), ...change }
        try {
          const out = await processInWorker(file, next)
          if (!files.current.has(id)) return // the row was removed meanwhile
          ops.current.set(id, next)
          prepared.current.set(id, out.prepared)
          const old = rowsRef.current.find((r) => r.id === id)
          if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl)
          if (old?.originalUrl) URL.revokeObjectURL(old.originalUrl)
          patch(id, {
            status: 'ready',
            opKey: crypto.randomUUID(),
            previewUrl: bytesUrl(out.prepared.thumb.bytes),
            background: out.prepared.background,
            originalUrl: out.prepared.originalPreview ? bytesUrl(out.prepared.originalPreview) : null,
            tolerance: out.prepared.tolerance,
            auto: out.prepared.autoTolerance,
            enclosed: next.enclosed ?? false,
          })
        } catch (e) {
          patch(id, { status: 'failed', error: (e as { code?: LocalFailure }).code ?? 'undecodable' })
        }
      })
    },
    [patch],
  )
  const setCutout = useCallback((id: string, on: boolean) => edit(id, { cutout: on }), [edit])

  const start = useCallback(async () => {
    if (running) return
    setRunning(true)
    setStopped(null)
    const signal = abort.current.signal
    try {
      for (;;) {
        const row = nextToUpload(rowsRef.current, defaultsRef.current)
        const p = row && prepared.current.get(row.id)
        if (!row || !p || signal.aborted) break
        const where = effective(row, defaultsRef.current)
        patch(row.id, { status: 'uploading', error: null })
        try {
          const res = await uploadItemImage(getClient(), {
            operationKey: row.opKey,
            main: p.main.bytes,
            thumb: p.thumb.bytes,
            sourceHash: p.sourceHash,
            categoryId: where.categoryId,
            subcategoryId: where.subcategoryId || null,
            name: row.name.trim() || null,
          })
          let metadataFailed = false
          if (row.tagIds.length || row.brand.trim())
            // The item was just created, so its revision is 1. A failure here leaves the item in place.
            await updateItem(getClient(), res.itemId, 1, {
              tagIds: row.tagIds,
              brand: row.brand.trim() || null,
            }).catch(() => (metadataFailed = true))
          prepared.current.delete(row.id)
          files.current.delete(row.id) // nothing to undo once it is stored
          if (row.originalUrl) URL.revokeObjectURL(row.originalUrl)
          existing.current[p.sourceHash] = (existing.current[p.sourceHash] ?? 0) + 1
          patch(row.id, { status: 'done', metadataFailed, originalUrl: null })
          void qc.invalidateQueries({ queryKey: ['taxonomy'] })
          void qc.invalidateQueries({ queryKey: ['items', userId] })
        } catch (e) {
          const code: UploadError = e instanceof UploadFailure ? e.code : 'upload_failed'
          if (code === 'rate_limited' && !exhausted(row.attempts)) {
            // Wait, then retry with the SAME operation key: a repeat of a request that did reach the server cannot duplicate.
            patch(row.id, { status: 'paused', attempts: row.attempts + 1, error: code })
            for (let s = pauseSeconds(row.attempts); s > 0 && !signal.aborted; s--) {
              setCountdown(s)
              await sleep(1000, signal)
            }
            setCountdown(null)
            patch(row.id, { status: 'ready', error: null })
            continue
          }
          // An expired reservation needs a fresh operation; everything else retries safely with the same key.
          patch(row.id, {
            status: 'failed',
            error: code,
            ...(code === 'reservation_expired' ? { opKey: crypto.randomUUID() } : {}),
          })
          if (stopsBatch(code)) {
            setStopped(code)
            break
          }
        }
      }
    } finally {
      setCountdown(null)
      setRunning(false)
    }
  }, [patch, qc, running, userId])

  return {
    rows,
    running,
    countdown,
    stopped,
    addFiles,
    setCutout,
    edit,
    fileOf: (id: string) => files.current.get(id) ?? null,
    opsOf: (id: string): EditOps => ops.current.get(id) ?? { ...NO_OPS, cutout: true },
    start,
    change: patch,
    remove: (id: string) => {
      const r = rowsRef.current.find((x) => x.id === id)
      if (r?.previewUrl) URL.revokeObjectURL(r.previewUrl)
      if (r?.originalUrl) URL.revokeObjectURL(r.originalUrl)
      prepared.current.delete(id)
      files.current.delete(id)
      ops.current.delete(id)
      commit((rs) => rs.filter((x) => x.id !== id))
      recompute()
    },
    retry: () => commit(retryFailed),
  }
}
