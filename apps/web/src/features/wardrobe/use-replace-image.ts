import { replaceItemImage, UploadFailure } from '@smart-wardrobe/database'
import { NO_OPS, processInWorker, type Prepared } from '@smart-wardrobe/image-processing'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getClient } from '../../shared/supabase'
import type { UploadError } from '../upload'

export type ReplaceState = {
  status: 'idle' | 'processing' | 'ready' | 'uploading' | 'done'
  error: UploadError | null
  previewUrl: string | null
}
const INITIAL: ReplaceState = { status: 'idle', error: null, previewUrl: null }

/** Prepares a new photo locally (the same pipeline as upload) and swaps it into an existing item. The item keeps its id. */
export function useReplaceImage(userId: string, itemId: string, onReplaced?: () => void | Promise<void>) {
  const [state, setState] = useState<ReplaceState>(INITIAL)
  const qc = useQueryClient()
  const prepared = useRef<Prepared | null>(null)
  const opKey = useRef('')
  const run = useRef(0)
  const url = useRef<string | null>(null)
  const drop = () => {
    if (url.current) URL.revokeObjectURL(url.current)
    url.current = null
  }
  useEffect(() => drop, [])

  const choose = useCallback(async (file: File) => {
    const mine = ++run.current
    setState({ status: 'processing', error: null, previewUrl: url.current })
    try {
      const out = await processInWorker(file, NO_OPS)
      if (mine !== run.current) return
      prepared.current = out.prepared
      opKey.current = crypto.randomUUID() // a different payload needs a different operation
      drop()
      url.current = URL.createObjectURL(
        new Blob([out.prepared.main.bytes as Uint8Array<ArrayBuffer>], { type: 'image/webp' }),
      )
      setState({ status: 'ready', error: null, previewUrl: url.current })
    } catch (e) {
      if (mine !== run.current) return
      prepared.current = null
      setState({
        status: 'idle',
        error: (e as { code?: UploadError }).code ?? 'undecodable',
        previewUrl: null,
      })
    }
  }, [])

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
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['items', userId] }),
        qc.invalidateQueries({ queryKey: ['item', userId] }),
      ])
      await onReplaced?.()
      setState({ status: 'done', error: null, previewUrl: null })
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

  return { state, choose, submit }
}
