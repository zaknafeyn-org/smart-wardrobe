import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './types.generated'

export type AppClient = SupabaseClient<Database>

/** Browser-safe client: only the public URL and publishable key, never privileged credentials. */
export function createAppClient(url: string, publishableKey: string): AppClient {
  if (!url || !publishableKey) throw new Error('missing Supabase URL or publishable key')
  return createClient<Database>(url, publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true },
    // Private responses must never be kept by the browser's HTTP cache, whatever headers the service sends.
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  })
}
