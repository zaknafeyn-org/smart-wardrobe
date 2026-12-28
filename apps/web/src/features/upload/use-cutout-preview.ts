import {
  openCutoutSession,
  type Background,
  type CutoutSession,
  type EditOps,
} from '@smart-wardrobe/image-processing'
import { useCallback, useEffect, useRef, useState } from 'react'

export interface LiveCut {
  /** Object URL of the preview while the slider moves; null when the committed picture is the one to show. */
  url: string | null
  background: Background | null
  tolerance: number | null
  auto: number | null
  busy: boolean
}
const EMPTY: LiveCut = { url: null, background: null, tolerance: null, auto: null, busy: false }

/** A session depends on the file and on the edits applied before the cut. */
export const sessionKey = (f: File, ops: EditOps): string =>
  `${f.name}:${f.size}:${f.lastModified}:${ops.turns}:${ops.flip ? 1 : 0}:${JSON.stringify(ops.crop ?? null)}`

/**
 * Live preview for the tolerance slider. One worker session (one decoded copy of the photo) is opened on first use and
 * reused; each move only re-runs the cut. The newest position wins. `close` releases the worker and the copy.
 */
export function useCutoutPreview() {
  const [live, setLive] = useState<LiveCut>(EMPTY)
  const session = useRef<CutoutSession | null>(null)
  const key = useRef('')
  const opening = useRef<Promise<CutoutSession | null> | null>(null)
  const url = useRef<string | null>(null)
  const gen = useRef(0)

  const dropUrl = () => {
    if (url.current) URL.revokeObjectURL(url.current)
    url.current = null
  }
  const close = useCallback(() => {
    gen.current++
    session.current?.close()
    session.current = null
    opening.current = null
    key.current = ''
    dropUrl()
    setLive(EMPTY)
  }, [])
  useEffect(() => close, [close])

  const ensure = useCallback(async (file: File, ops: EditOps): Promise<CutoutSession | null> => {
    const k = sessionKey(file, ops)
    if (key.current === k && session.current) return session.current
    if (key.current === k && opening.current) return opening.current
    session.current?.close()
    session.current = null
    key.current = k
    const mine = ++gen.current
    opening.current = openCutoutSession(file, ops).then(
      (s) => {
        if (mine !== gen.current) {
          s.close()
          return null
        }
        session.current = s
        return s
      },
      () => null,
    )
    return opening.current
  }, [])

  /** Re-cuts with the given values and shows the result. Superseded calls are dropped. */
  const move = useCallback(
    async (file: File, ops: EditOps, p: { tolerance?: number; enclosed?: boolean }) => {
      setLive((l) => ({ ...l, busy: true }))
      const s = await ensure(file, ops)
      if (!s) return setLive((l) => ({ ...l, busy: false }))
      const r = await s.cut(p)
      if (!r || s !== session.current) return
      dropUrl()
      if (r.result)
        url.current = URL.createObjectURL(
          new Blob([r.result as Uint8Array<ArrayBuffer>], { type: 'image/webp' }),
        )
      setLive({
        url: url.current,
        background: r.background,
        tolerance: r.tolerance,
        auto: r.auto,
        busy: false,
      })
    },
    [ensure],
  )
  /** Opens the session ahead of the first move (on focus or pointer down) so the first tick is quick. */
  const warm = useCallback((file: File, ops: EditOps) => void ensure(file, ops), [ensure])
  /** The committed picture now matches the slider: stop showing the transient preview. */
  const settle = useCallback(() => {
    dropUrl()
    setLive((l) => ({ ...l, url: null, busy: false }))
  }, [])

  return { live, move, warm, settle, close }
}
