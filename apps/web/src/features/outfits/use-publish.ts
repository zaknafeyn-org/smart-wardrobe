import { DataError, publishOutfit, uploadOutfitPreview, UploadFailure } from '@smart-wardrobe/database'
import { previewInWorker } from '@smart-wardrobe/image-processing'
import { useCallback, useState } from 'react'
import { getClient } from '../../shared/supabase'
import { decodeStored } from './assets'
import { renderPixels } from './export'
import type { useDraft } from './use-draft'
import type { Garment } from './use-editor'

export type PublishPhase = 'saving' | 'rendering' | 'uploading' | 'publishing'
export type PublishError = 'empty' | 'name' | 'unsaved' | 'stale' | 'changed' | 'limit' | 'network' | 'failed'
export type PublishState =
  | { step: 'idle' }
  | { step: 'working'; phase: PublishPhase }
  | { step: 'done' }
  | { step: 'error'; reason: PublishError }

export const PREVIEW_SIDE = 768

function reasonOf(e: unknown): PublishError {
  if (e instanceof UploadFailure) {
    if (e.code === 'stale') return 'stale'
    if (e.code === 'byte_limit' || e.code === 'global_limit') return 'limit'
    if (e.code === 'network') return 'network'
    return 'failed'
  }
  if (e instanceof DataError) {
    if (e.code === 'stale') return 'stale'
    if (e.code === 'conflict') return 'changed'
    if (e.code === 'name_required') return 'name'
    return 'failed'
  }
  return 'failed'
}

/**
 * Publication in order: the draft is saved first, then its preview is rendered and stored for exactly that revision, then the
 * server promotes the draft and the preview together or not at all. Any failure leaves the draft as it was.
 */
export function usePublish(
  draft: ReturnType<typeof useDraft>,
  garments: Record<string, Garment>,
  hasPublished: boolean,
) {
  const [state, setState] = useState<PublishState>({ step: 'idle' })
  const [published, setPublished] = useState(hasPublished)

  const publish = useCallback(async () => {
    const fail = (reason: PublishError) => setState({ step: 'error', reason })
    if (!draft.meta.title?.trim()) return fail('name')
    setState({ step: 'working', phase: 'saving' })
    try {
      const at = await draft.settle()
      if (!at) return fail('unsaved')
      if (!at.comp.items.length) return fail('empty')
      setState({ step: 'working', phase: 'rendering' })
      const pixels = await renderPixels(
        at.comp,
        (id) => {
          const key = garments[id]?.mainKey
          return key ? decodeStored(key) : Promise.reject(new Error('missing image'))
        },
        PREVIEW_SIDE,
      )
      const { main, thumb } = await previewInWorker(pixels)
      setState({ step: 'working', phase: 'uploading' })
      const op = crypto.randomUUID()
      await uploadOutfitPreview(getClient(), {
        operationKey: op,
        outfitId: at.id,
        revision: at.revision,
        main: main.bytes,
        thumb: thumb.bytes,
      })
      setState({ step: 'working', phase: 'publishing' })
      const revision = await publishOutfit(getClient(), at.id, at.revision, op)
      draft.afterPublish(revision, at)
      setPublished(true)
      setState({ step: 'done' })
    } catch (e) {
      fail(reasonOf(e))
    }
  }, [draft, garments])

  return { state, published, publish, clear: useCallback(() => setState({ step: 'idle' }), []) }
}
