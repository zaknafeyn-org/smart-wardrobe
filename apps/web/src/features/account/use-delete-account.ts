import { deleteAccount, isFresh, lastSignInAt, type DeleteResult } from '@smart-wardrobe/database'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { getClient } from '../../shared/supabase'

export type DeleteReason = Extract<DeleteResult, { state: 'refused' }>['reason']

/** Whether the person signed in recently enough for the server to accept a deletion, read from the access token. */
export function useFreshSignIn() {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['signed-in-at'],
    queryFn: async () => lastSignInAt((await getClient().auth.getSession()).data.session?.access_token),
    staleTime: 0,
  })
  return {
    ready: q.isSuccess,
    fresh: q.isSuccess && isFresh(q.data),
    recheck: () => qc.invalidateQueries({ queryKey: ['signed-in-at'] }),
  }
}

export function useDeleteAccount() {
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState<DeleteReason | null>(null)
  const run = useCallback(async (confirm: string) => {
    setBusy(true)
    setReason(null)
    const r = await deleteAccount(getClient(), import.meta.env.VITE_SUPABASE_URL ?? '', confirm)
    if (r.state === 'refused') {
      setReason(r.reason)
      setBusy(false)
      return
    }
    // The server already ended this session. A full navigation drops every cache, draft and in-memory secret.
    window.location.replace(r.state === 'pending' ? '/goodbye?pending=1' : '/goodbye')
  }, [])
  return { busy, reason, run }
}
