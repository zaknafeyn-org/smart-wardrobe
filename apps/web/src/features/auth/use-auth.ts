import { AccountError, activate, getAccount, type Account } from '@smart-wardrobe/database'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { resetSession } from '../../shared/session'
import { getClient } from '../../shared/supabase'
import { takeInvite } from './invite'

export type AuthState =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'denied'; userId: string }
  | { kind: 'error'; userId: string; retry: () => void }
  | { kind: 'suspended'; userId: string }
  | { kind: 'active'; userId: string; account: Account }

/** Owns the Supabase auth listener. Identity changes discard every cached private value. */
export function useUserId(): string | null | undefined {
  const qc = useQueryClient()
  const [userId, setUserId] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    const auth = getClient().auth
    let current: string | null | undefined
    const apply = (id: string | null) => {
      if (current !== undefined && current !== id) {
        void qc.cancelQueries()
        qc.clear()
        resetSession()
      }
      current = id
      setUserId(id)
    }
    void auth.getSession().then(({ data }) => apply(data.session?.user.id ?? null))
    const { data } = auth.onAuthStateChange((_e, session) => apply(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [qc])
  return userId
}

export function useAuthState(): AuthState {
  const userId = useUserId()
  const q = useQuery({
    queryKey: ['account', userId],
    enabled: !!userId,
    retry: false,
    staleTime: Infinity,
    queryFn: async (): Promise<Account | 'denied'> => {
      const client = getClient()
      const existing = await getAccount(client)
      if (existing) return existing
      try {
        await activate(client, takeInvite())
      } catch (e) {
        if (e instanceof AccountError && e.code === 'admission_denied') return 'denied'
        throw e
      }
      const created = await getAccount(client)
      return created ?? 'denied'
    },
  })
  if (userId === undefined) return { kind: 'loading' }
  if (userId === null) return { kind: 'signed-out' }
  if (q.isPending) return { kind: 'loading' }
  if (q.isError) return { kind: 'error', userId, retry: () => void q.refetch() }
  if (q.data === 'denied') return { kind: 'denied', userId }
  if (q.data.membership.status !== 'active') return { kind: 'suspended', userId }
  return { kind: 'active', userId, account: q.data }
}

export function useSignIn() {
  return {
    /** `path` is where Google returns to; `again` makes Google ask for the password even if it is signed in already. */
    google: async (path = '', again = false) => {
      const { error } = await getClient().auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin + path,
          ...(again ? { queryParams: { prompt: 'login' } } : {}),
        },
      })
      if (error) throw error
    },
    /** Local e2e only; the UI hides it unless VITE_TEST_LOGIN=1 and production builds reject that flag. */
    password: async (email: string, password: string) => {
      const { error } = await getClient().auth.signInWithPassword({ email, password })
      if (error) throw error
    },
    testLoginEnabled: import.meta.env.VITE_TEST_LOGIN === '1',
  }
}

export function useSignOut() {
  const qc = useQueryClient()
  return async () => {
    await qc.cancelQueries()
    await getClient().auth.signOut()
    qc.clear()
    resetSession()
  }
}
