import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './types.generated'

export type AppClient = SupabaseClient<Database>

/** Whether the service answered usefully: a network failure or a server error (5xx) means it did not; a 4xx did answer. */
export const reachable = (
  outcome: { status: number } | { error: unknown },
  online: boolean,
): boolean | null => {
  if ('error' in outcome) {
    const e = outcome.error as { name?: string }
    if (e?.name === 'AbortError') return null // a cancelled request says nothing about the service
    return online ? false : null // offline is reported by the connectivity notice, not as an outage
  }
  return outcome.status < 500
}

/** Browser-safe client: only the public URL and publishable key, never privileged credentials. */
export function createAppClient(
  url: string,
  publishableKey: string,
  /** Told after every request whether the service answered (true) or failed to (false). */
  onReach?: (ok: boolean) => void,
): AppClient {
  if (!url || !publishableKey) throw new Error('missing Supabase URL or publishable key')
  return createClient<Database>(url, publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true },
    // Private responses must never be kept by the browser's HTTP cache, whatever headers the service sends.
    global: {
      fetch: async (input, init) => {
        const online = typeof navigator === 'undefined' ? true : navigator.onLine
        try {
          const res = await fetch(input, { ...init, cache: 'no-store' })
          const ok = reachable(res, online)
          if (ok !== null) onReach?.(ok)
          return res
        } catch (error) {
          const ok = reachable({ error }, online)
          if (ok !== null) onReach?.(ok)
          throw error
        }
      },
    },
  })
}
