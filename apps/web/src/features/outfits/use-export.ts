import type { Composition } from '@smart-wardrobe/domain'
import { useCallback, useState } from 'react'
import { decodeStored } from './assets'
import { exportComposition, extensionFor, type ExportType } from './export'
import { shareOrDownload, type ShareOutcome } from './share'
import type { Garment } from './use-editor'

export type ExportState =
  | { status: 'idle' }
  | { status: 'preparing' }
  | { status: 'ready'; file: File; comp: Composition }
  | { status: 'error'; reason: 'empty' | 'failed' }

/** Two steps, because sharing must start from a fresh click: prepare (slow), then share or download (instant). */
export function useExport(comp: Composition, garments: Record<string, Garment>) {
  const [state, setState] = useState<ExportState>({ status: 'idle' })
  const [outcome, setOutcome] = useState<ShareOutcome | null>(null)

  const prepare = useCallback(
    async (type: ExportType) => {
      if (!comp.items.length) return setState({ status: 'error', reason: 'empty' })
      setOutcome(null)
      setState({ status: 'preparing' })
      try {
        const blob = await exportComposition(
          comp,
          (id) => {
            const key = garments[id]?.mainKey
            if (!key) return Promise.reject(new Error('missing image'))
            return decodeStored(key)
          },
          { type },
        )
        setState({ status: 'ready', file: new File([blob], `outfit.${extensionFor(type)}`, { type }), comp })
      } catch {
        setState({ status: 'error', reason: 'failed' })
      }
    },
    [comp, garments],
  )
  const send = useCallback(async (file: File) => setOutcome(await shareOrDownload(file)), [])
  // A prepared image describes the composition it was made from; any later edit makes it stale.
  const current: ExportState = state.status === 'ready' && state.comp !== comp ? { status: 'idle' } : state
  return { state: current, outcome, prepare, send }
}
