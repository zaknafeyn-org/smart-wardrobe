import { modelInputInWorker, type Mask } from '@smart-wardrobe/image-processing'
import { useCallback, useEffect, useRef, useState } from 'react'
import { localCutoutEnabled } from '../../shared/flags'

export type SmartState = 'idle' | 'working' | 'failed'
export type SmartError = 'model_unavailable' | 'model_mismatch' | 'failed' | 'undecodable'

/**
 * The experimental on-device cutout. With the flag off nothing here loads: the package (and through it the runtime and the
 * model) is only imported when the person asks. Everything runs in workers on this device; `cancel` stops the work.
 */
export function useSmartCutout() {
  const enabled = localCutoutEnabled()
  const [state, setState] = useState<SmartState>('idle')
  const [error, setError] = useState<SmartError | null>(null)
  const run = useRef(0)
  const stop = useRef<(() => void) | null>(null)

  const cancel = useCallback(() => {
    run.current++
    stop.current?.()
    stop.current = null
    setState('idle')
  }, [])
  useEffect(() => cancel, [cancel])

  /** Resolves with the mask, or null when cancelled or failed (the error is set); the original is never touched. */
  const start = useCallback(async (file: File): Promise<Mask | null> => {
    if (!localCutoutEnabled()) return null
    const mine = ++run.current
    setState('working')
    setError(null)
    try {
      const { openLocalCutout, MODEL } = await import('@smart-wardrobe/local-cutout')
      const [session, input] = await Promise.all([openLocalCutout(), modelInputInWorker(file, MODEL.size)])
      stop.current = session.close
      if (mine !== run.current) return (session.close(), null)
      const data = await session.segment(input)
      session.close()
      stop.current = null
      if (mine !== run.current) return null
      setState('idle')
      return { size: MODEL.size, data }
    } catch (e) {
      if (mine !== run.current) return null // cancelled: no error to show
      const code = (e as { code?: string }).code
      setError(
        code === 'model_unavailable' || code === 'model_mismatch' || code === 'undecodable' ? code : 'failed',
      )
      setState('failed')
      return null
    }
  }, [])

  return { enabled, state, error, start, cancel }
}
