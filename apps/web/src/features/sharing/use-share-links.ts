import {
  createShareLink,
  DataError,
  DEFAULT_SHARE_FIELDS,
  linkStatus,
  listShareLinks,
  revokeShareLink,
  SHARE_FIELDS,
  type LinkStatus,
  type ShareField,
  type ShareLink,
} from '@smart-wardrobe/database'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { getClient } from '../../shared/supabase'

export { DEFAULT_SHARE_FIELDS, SHARE_FIELDS, linkStatus }
export type { LinkStatus, ShareField, ShareLink }
export type Expiry = 'never' | '1d' | '7d' | '30d'
const DAYS: Record<Exclude<Expiry, 'never'>, number> = { '1d': 1, '7d': 7, '30d': 30 }
export type ShareError = 'link_limit' | 'not_published' | 'failed'
export interface Draft {
  fields: ShareField[]
  expiry: Expiry
  allowDownload: boolean
}
export const FRESH: Draft = { fields: [...DEFAULT_SHARE_FIELDS], expiry: 'never', allowDownload: false }

/** The address of a link. The secret goes after `#`, so no server, log or referrer ever receives it. */
export const linkUrl = (origin: string, secret: string) => `${origin}/share#${secret}`

export function useShareLinks(userId: string, outfitId: string, enabled: boolean) {
  const qc = useQueryClient()
  const key = ['share-links', userId, outfitId]
  const q = useQuery({
    queryKey: key,
    queryFn: () => listShareLinks(getClient(), outfitId),
    enabled,
    staleTime: 30_000,
  })
  const [draft, setDraft] = useState<Draft>(FRESH)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ShareError | null>(null)
  /** The only moment a secret exists in the browser: shown once, then gone. */
  const [created, setCreated] = useState<{ url: string; id: string } | null>(null)

  const toggle = useCallback(
    (f: ShareField) =>
      setDraft((d) => ({
        ...d,
        fields: d.fields.includes(f) ? d.fields.filter((x) => x !== f) : [...d.fields, f],
      })),
    [],
  )
  const create = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const expiresAt =
        draft.expiry === 'never' ? null : new Date(Date.now() + DAYS[draft.expiry] * 86_400_000).toISOString()
      const r = await createShareLink(getClient(), {
        outfit: outfitId,
        fields: draft.fields,
        allowDownload: draft.allowDownload,
        expiresAt,
      })
      setCreated({ url: linkUrl(window.location.origin, r.secret), id: r.id })
      setDraft(FRESH)
      await qc.invalidateQueries({ queryKey: key })
    } catch (e) {
      setError(
        e instanceof DataError && (e.code === 'link_limit' || e.code === 'not_published') ? e.code : 'failed',
      )
    } finally {
      setBusy(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, outfitId, qc])
  const revoke = useCallback(
    async (id: string) => {
      setBusy(true)
      setError(null)
      try {
        await revokeShareLink(getClient(), id)
        if (created?.id === id) setCreated(null)
        await qc.invalidateQueries({ queryKey: key })
      } catch {
        setError('failed')
      } finally {
        setBusy(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [created, qc],
  )
  return {
    links: q.data ?? [],
    loading: q.isPending && q.fetchStatus !== 'idle',
    draft,
    setDraft,
    toggle,
    create,
    revoke,
    busy,
    error,
    created,
    dismiss: () => setCreated(null),
  }
}
