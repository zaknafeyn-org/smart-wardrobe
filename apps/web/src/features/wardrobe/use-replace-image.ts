import { replaceItemImage, UploadFailure } from '@smart-wardrobe/database'
import {
  NO_OPS,
  processInWorker,
  type Background,
  type EditOps,
  type Prepared,
} from '@smart-wardrobe/image-processing'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getClient } from '../../shared/supabase'
import type { UploadError } from '../upload'

export type ReplaceState = {
  status: 'idle' | 'processing' | 'ready' | 'uploading' | 'done'
  error: UploadError | null
  previewUrl: string | null
  background: Background | null
  originalUrl: string | null
  tolerance: number | null
  auto: number | null
}
const INITIAL: ReplaceState = {
  status: 'idle',
  error: null,
  previewUrl: null,
  background: null,
  originalUrl: null,
  tolerance: null,
  auto: null,
}

/** Prepares a new photo locally (the same pipeline as upload) and swaps it into an existing item. The item keeps its id. */
export function useReplaceImage(userId: string, itemId: string, onReplaced?: () => void | Promise<void>) {
  const [state, setState] = useState<ReplaceState>(INITIAL)
  const qc = useQueryClient()
  const prepared = useRef<Prepared | null>(null)
  const opKey = useRef('')
  const run = useRef(0)
  const url = useRef<string | null>(null)
  const original = useRef<string | null>(null) // small before-picture from the worker, only while the cut is kept
  const file = useRef<File | null>(null)
  const [ops, setOps] = useState<EditOps>(NO_OPS)
  const drop = () => {
    if (url.current) URL.revokeObjectURL(url.current)
    url.current = null
  }
  const dropOriginal = () => {
    if (original.current) URL.revokeObjectURL(original.current)
    original.current = null
  }
  useEffect(
    () => () => {
      drop()
      dropOriginal()
    },
    [],
  )

  const prepare = useCallback(async (f: File, next: EditOps) => {
    const mine = ++run.current
    setState((s) => ({ ...s, status: 'processing', error: null }))
    try {
      const out = await processInWorker(f, next)
      if (mine !== run.current) return
      prepared.current = out.prepared
      setOps(next)
      opKey.current = crypto.randomUUID() // a different payload needs a different operation
      drop()
      dropOriginal()
      if (out.prepared.originalPreview)
        original.current = URL.createObjectURL(
          new Blob([out.prepared.originalPreview as Uint8Array<ArrayBuffer>], { type: 'image/webp' }),
        )
      url.current = URL.createObjectURL(
        new Blob([out.prepared.main.bytes as Uint8Array<ArrayBuffer>], { type: 'image/webp' }),
      )
      setState({
        status: 'ready',
        error: null,
        previewUrl: url.current,
        background: out.prepared.background,
        originalUrl: original.current,
        tolerance: out.prepared.tolerance,
        auto: out.prepared.autoTolerance,
      })
    } catch (e) {
      if (mine !== run.current) return
      prepared.current = null
      setState({
        ...INITIAL,
        error: (e as { code?: UploadError }).code ?? 'undecodable',
      })
    }
  }, [])

  /** Background removal is offered automatically; `setCutout(false)` undoes it and keeps the photo as it is. */
  const choose = useCallback(
    async (f: File) => {
      file.current = f
      await prepare(f, { ...NO_OPS, cutout: true })
    },
    [prepare],
  )
  const setCutout = useCallback(
    (on: boolean) => {
      if (file.current) void prepare(file.current, { ...ops, cutout: on })
    },
    [prepare, ops],
  )
  /** Changes the tolerance or the enclosed-areas option and prepares the photo again. */
  const edit = useCallback(
    (patch: Partial<EditOps>) => {
      if (file.current) void prepare(file.current, { ...ops, ...patch })
    },
    [prepare, ops],
  )

  const submit = useCallback(async () => {
    const p = prepared.current
    if (!p) return
    setState((s) => ({ ...s, status: 'uploading', error: null }))
    try {
      await replaceItemImage(getClient(), itemId, {
        operationKey: opKey.current,
        main: p.main.bytes,
        thumb: p.thumb.bytes,
        sourceHash: p.sourceHash,
      })
      prepared.current = null
      drop()
      dropOriginal()
      file.current = null
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['items', userId] }),
        qc.invalidateQueries({ queryKey: ['item', userId] }),
      ])
      await onReplaced?.()
      setState({ ...INITIAL, status: 'done' })
    } catch (e) {
      // An expired reservation needs a fresh operation; everything else retries safely with the same key.
      if (e instanceof UploadFailure && e.code === 'reservation_expired') opKey.current = crypto.randomUUID()
      setState((s) => ({
        ...s,
        status: 'ready',
        error: e instanceof UploadFailure ? e.code : 'upload_failed',
      }))
    }
  }, [itemId, onReplaced, qc, userId])

  return { state, file: file.current, ops, choose, setCutout, edit, submit }
}
