import { createAppClient } from '@smart-wardrobe/database'

let client: ReturnType<typeof createAppClient> | undefined
/** Single browser client built from public env only. Used by feature hooks, never by components. */
export function getClient() {
  client ??= createAppClient(
    import.meta.env.VITE_SUPABASE_URL ?? '',
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '',
  )
  return client
}
