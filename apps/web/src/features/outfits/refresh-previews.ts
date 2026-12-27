import { getOutfit, garmentsFor, refreshPreview, uploadOutfitPreview } from '@smart-wardrobe/database'
import { previewInWorker } from '@smart-wardrobe/image-processing'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getClient } from '../../shared/supabase'
import { decodeStored } from './assets'
import { renderPixels } from './export'
import { PREVIEW_RENDERER, PREVIEW_SIDE, again } from './use-publish'
import type { OutfitCard } from './use-outfits'

/**
 * Draws a new preview of the PUBLISHED composition from the garments' current images and swaps it in. The composition,
 * name and publication time do not change. Returns false when there is nothing to refresh any more.
 */
export async function refreshOnePreview(outfitId: string): Promise<boolean> {
  const client = getClient()
  const o = await getOutfit(client, outfitId)
  const comp = o?.published?.composition
  if (!o || !comp || !comp.items.length) return false
  const refs = await garmentsFor(
    client,
    comp.items.map((i) => i.clothingId),
  )
  const keyOf = new Map(refs.map((g) => [g.id, g.mainKey]))
  const pixels = await renderPixels(
    comp,
    (id) => {
      const key = keyOf.get(id)
      return key ? decodeStored(key) : Promise.reject(new Error('missing image'))
    },
    PREVIEW_SIDE,
  )
  const { main, thumb } = await previewInWorker(pixels)
  const op = crypto.randomUUID()
  await again(() =>
    uploadOutfitPreview(client, {
      operationKey: op,
      outfitId,
      revision: o.revision,
      renderer: PREVIEW_RENDERER,
      main: main.bytes,
      thumb: thumb.bytes,
      target: 'published',
    }),
  )
  await again(() => refreshPreview(client, outfitId, op, o.published!.publishedAt!))
  return true
}

export interface RefreshState {
  /** Stale previews still waiting or being drawn. */
  pending: number
  /** One is being drawn right now. */
  working: boolean
  /** Previews that could not be refreshed in this visit (they stay marked outdated). */
  failed: number
  retry: () => void
}

/**
 * The owner-side queue: the stale previews among the visible published outfits are redrawn one at a time, a few per
 * visit, and the grid is refreshed after each. A failure is remembered for this visit so one broken outfit cannot loop,
 * and a retry clears it. The next visit starts again from what the server says is stale.
 */
export function useRefreshPreviews(
  userId: string,
  cards: readonly OutfitCard[],
  enabled: boolean,
  batch = 6,
): RefreshState {
  const qc = useQueryClient()
  const done = useRef(0)
  const running = useRef(false)
  const [working, setWorking] = useState(false)
  const [failedIds, setFailedIds] = useState<readonly string[]>([])
  const [round, setRound] = useState(0)

  const stale = cards.filter((c) => c.hasPublished && c.previewStale)
  const next = stale.find((c) => !failedIds.includes(c.id))

  useEffect(() => {
    if (!enabled || !next || running.current || done.current >= batch) return
    running.current = true
    setWorking(true)
    void (async () => {
      try {
        await refreshOnePreview(next.id)
        done.current += 1
      } catch {
        setFailedIds((ids) => [...ids, next.id])
      } finally {
        running.current = false
        setWorking(false)
        await qc.invalidateQueries({ queryKey: ['outfits', userId] })
      }
    })()
  }, [enabled, next, batch, qc, userId, round])

  const retry = useCallback(() => {
    done.current = 0
    setFailedIds([])
    setRound((r) => r + 1)
  }, [])

  return { pending: stale.length, working, failed: failedIds.length, retry }
}
