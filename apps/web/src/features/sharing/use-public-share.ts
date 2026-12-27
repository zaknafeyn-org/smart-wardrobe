import { openShare, openShareImage, type PublicShare } from '@smart-wardrobe/database'
import { useEffect, useState } from 'react'

export type View =
  | { phase: 'loading' }
  | { phase: 'unavailable' | 'throttled' | 'error' | 'refreshing' }
  | { phase: 'ready'; share: Extract<PublicShare, { state: 'ready' }>; imageUrl: string | null }

/** The secret lives in the URL fragment: it is never sent to a server by the browser and never appears in a referrer. */
export const secretFromHash = (hash: string): string | null => {
  const s = hash.replace(/^#/, '')
  return /^[A-Za-z0-9_-]{43}$/.test(s) ? s : null
}
const RETRY_MS = 8000

/**
 * Opens a share link: the projection, then the checked picture, both by POST and uncached. While the picture is being
 * refreshed it asks again; anything it cannot show is one generic state.
 */
export function usePublicShare(hash: string): View {
  const secret = secretFromHash(hash)
  const [view, setView] = useState<View>({ phase: 'loading' })
  useEffect(() => {
    if (!secret) return
    const base = import.meta.env.VITE_SUPABASE_URL ?? ''
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let url: string | null = null
    const load = async () => {
      const share = await openShare(base, secret)
      if (cancelled) return
      if (share.state !== 'ready') {
        setView({ phase: share.state })
        if (share.state === 'refreshing' || share.state === 'throttled')
          timer = setTimeout(() => void load(), RETRY_MS)
        return
      }
      const img = await openShareImage(base, secret)
      if (cancelled) return
      if (img instanceof Blob) {
        if (url) URL.revokeObjectURL(url)
        url = URL.createObjectURL(img)
        setView({ phase: 'ready', share, imageUrl: url })
      } else if (img.state === 'refreshing') {
        setView({ phase: 'refreshing' })
        timer = setTimeout(() => void load(), RETRY_MS)
      } else setView({ phase: img.state === 'unavailable' ? 'unavailable' : 'error' })
    }
    void load()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
    }
  }, [secret])
  return secret ? view : { phase: 'unavailable' }
}
