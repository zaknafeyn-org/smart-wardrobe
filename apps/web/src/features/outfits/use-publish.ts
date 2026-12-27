import { DataError, publishOutfit, uploadOutfitPreview, UploadFailure } from '@smart-wardrobe/database'
import { previewInWorker } from '@smart-wardrobe/image-processing'
import { useCallback, useState } from 'react'
import { getClient } from '../../shared/supabase'
import { decodeStored } from './assets'
import { renderPixels } from './export'
import type { useDraft } from './use-draft'
import type { Garment } from './use-editor'

export type PublishPhase = 'saving' | 'rendering' | 'uploading' | 'publishing'
export type PublishError =
  'edited' | 'renderer' | 'empty' | 'name' | 'unsaved' | 'stale' | 'changed' | 'limit' | 'network' | 'failed'
export type PublishState =
  | { step: 'idle' }
  | { step: 'working'; phase: PublishPhase }
  | { step: 'done' }
  | { step: 'error'; reason: PublishError }

export const PREVIEW_SIDE = 768
/** Bump together with the server's `private.preview_renderer()` whenever the way previews are drawn changes. */
export const PREVIEW_RENDERER = 1

const lostConnection = (e: unknown) =>
  (e instanceof UploadFailure && e.code === 'network') ||
  (e instanceof DataError && e.code === 'request_failed')
/** One more try with the same operation after a lost connection: the server replays an answer it already gave. */
export async function again<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f()
  } catch (e) {
    if (lostConnection(e)) return f()
    throw e
  }
}

function reasonOf(e: unknown): PublishError {
  if (e instanceof UploadFailure) {
    if (e.code === 'stale') return 'stale'
    if (e.code === 'renderer_outdated') return 'renderer'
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
    let savedRevision = 0
    try {
      const at = await draft.settle()
      if (!at) return fail('unsaved')
      savedRevision = at.revision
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
      await again(() =>
        uploadOutfitPreview(getClient(), {
          operationKey: op,
          outfitId: at.id,
          revision: at.revision,
          renderer: PREVIEW_RENDERER,
          main: main.bytes,
          thumb: thumb.bytes,
        }),
      )
      setState({ step: 'working', phase: 'publishing' })
      const revision = await again(() => publishOutfit(getClient(), at.id, at.revision, op))
      draft.afterPublish(revision, at)
      setPublished(true)
      setState({ step: 'done' })
    } catch (e) {
      const reason = reasonOf(e)
      // The member's own edits saved a newer revision while the preview was being made: not another device's change.
      fail(reason === 'stale' && draft.current().revision > savedRevision ? 'edited' : reason)
    }
  }, [draft, garments])

  return { state, published, publish, clear: useCallback(() => setState({ step: 'idle' }), []) }
}
