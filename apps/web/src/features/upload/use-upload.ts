import {
  downloadThumbnail,
  countAssetsWithSourceHash,
  uploadItemImage,
  UploadFailure,
} from '@smart-wardrobe/database'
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
import { useSmartCutout } from './use-smart-cutout'

/** Stable reasons the screen translates. Nothing here consumes capacity: they happen before any request. */
export type LocalFailure = 'too_large' | 'undecodable' | 'empty_image' | 'too_complex'
export type UploadError = LocalFailure | UploadFailure['code']

export type UploadState = {
  status: 'idle' | 'processing' | 'ready' | 'uploading' | 'done'
  error: UploadError | null
  ops: EditOps
  previewUrl: string | null
  opaque: boolean
  /** What happened to the photo's background; null before a photo is processed. */
  background: Background | null
  /** The chosen photo as it is, for the before/after view. */
  originalUrl: string | null
  /** The tolerance of the cut picture and the automatic one, for the slider. */
  tolerance: number | null
  auto: number | null
  duplicates: number
  thumbUrl: string | null
}
const INITIAL: UploadState = {
  status: 'idle',
  error: null,
  ops: NO_OPS,
  previewUrl: null,
  opaque: false,
  background: null,
  originalUrl: null,
  tolerance: null,
  auto: null,
  duplicates: 0,
  thumbUrl: null,
}

const bytesUrl = (b: Uint8Array) =>
  URL.createObjectURL(new Blob([b as Uint8Array<ArrayBuffer>], { type: 'image/webp' }))

/** One garment, one image. The original file stays in memory only while edits can still be applied, then is dropped. */
export function useUpload() {
  const [state, setState] = useState<UploadState>(INITIAL)
  const qc = useQueryClient()
  const file = useRef<File | null>(null)
  const prepared = useRef<Prepared | null>(null)
  const opKey = useRef<string>('')
  const run = useRef(0) // discards results of superseded processing runs
  const urls = useRef<string[]>([])
  const smart = useSmartCutout()
  const { start: startSmart, cancel: cancelSmart } = smart

  const track = (u: string) => (urls.current.push(u), u)
  const revokeAll = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u))
    urls.current = []
  }
  useEffect(() => revokeAll, [])

  const process = useCallback(async (f: File, ops: EditOps) => {
    const mine = ++run.current
    setState((s) => ({ ...s, status: 'processing', error: null, ops }))
    try {
      const out = await processInWorker(f, ops)
      if (mine !== run.current) return
      prepared.current = out.prepared
      opKey.current = crypto.randomUUID() // a different payload needs a different operation
      const duplicates = await countAssetsWithSourceHash(getClient(), out.prepared.sourceHash).catch(() => 0)
      if (mine !== run.current) return
      revokeAll()
      setState({
        ...INITIAL,
        status: 'ready',
        ops,
        previewUrl: track(bytesUrl(out.prepared.main.bytes)),
        opaque: out.opaque,
        background: out.prepared.background,
        originalUrl: out.prepared.originalPreview ? track(bytesUrl(out.prepared.originalPreview)) : null,
        tolerance: out.prepared.tolerance,
        auto: out.prepared.autoTolerance,
        duplicates,
      })
    } catch (e) {
      if (mine !== run.current) return
      prepared.current = null
      const code = (e as { code?: LocalFailure }).code ?? 'undecodable'
      setState((s) => ({ ...s, status: file.current && s.previewUrl ? 'ready' : 'idle', error: code }))
    }
  }, [])

  const choose = useCallback(
    (f: File) => {
      file.current = f
      cancelSmart()
      // Background removal is offered automatically; the person can undo it and still upload the photo as it is.
      void process(f, { ...NO_OPS, cutout: true })
    },
    [process, cancelSmart],
  )
  const edit = useCallback(
    (patch: Partial<EditOps>) => {
      if (file.current) void process(file.current, { ...state.ops, ...patch })
    },
    [process, state.ops],
  )
  // Turning the removal off (or asking for the colour method again) also drops any on-device mask.
  const setCutout = useCallback((on: boolean) => edit({ cutout: on, mask: undefined }), [edit])
  /** Offers the on-device model for a photo the colour method could not separate; the result is previewed like any cut. */
  const smartCut = useCallback(async () => {
    const f = file.current
    if (!f) return
    const mask = await startSmart(f)
    if (mask && file.current === f) edit({ cutout: true, mask })
  }, [edit, startSmart])
  const turn = useCallback(
    (d: 1 | -1) => edit({ turns: (state.ops.turns + d + 4) % 4 }),
    [edit, state.ops.turns],
  )

  const submit = useCallback(
    async (v: { categoryId: string; subcategoryId: string | null; name: string }) => {
      const p = prepared.current
      if (!p) return
      setState((s) => ({ ...s, status: 'uploading', error: null }))
      try {
        const res = await uploadItemImage(getClient(), {
          operationKey: opKey.current,
          main: p.main.bytes,
          thumb: p.thumb.bytes,
          sourceHash: p.sourceHash,
          categoryId: v.categoryId,
          subcategoryId: v.subcategoryId,
          name: v.name.trim() || null,
        })
        const thumb = await downloadThumbnail(getClient(), res.assetId).catch(() => null)
        // Category item counts (and the remove dialog that trusts them) are now stale.
        void qc.invalidateQueries({ queryKey: ['taxonomy'] })
        file.current = null // the source is no longer needed
        prepared.current = null
        revokeAll()
        setState({ ...INITIAL, status: 'done', thumbUrl: thumb ? track(URL.createObjectURL(thumb)) : null })
      } catch (e) {
        // 'reservation_expired' needs a fresh operation; everything else retries safely with the same key.
        if (e instanceof UploadFailure && e.code === 'reservation_expired')
          opKey.current = crypto.randomUUID()
        setState((s) => ({
          ...s,
          status: 'ready',
          error: e instanceof UploadFailure ? e.code : 'upload_failed',
        }))
      }
    },
    [qc],
  )

  const reset = useCallback(() => {
    run.current++
    file.current = null
    prepared.current = null
    cancelSmart()
    revokeAll()
    setState(INITIAL)
  }, [cancelSmart])

  return {
    state,
    file: file.current,
    choose,
    edit,
    turn,
    setCutout,
    smart,
    smartCut,
    cancelSmart,
    submit,
    reset,
  }
}
