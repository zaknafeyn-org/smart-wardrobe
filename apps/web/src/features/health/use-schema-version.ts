import { getAppMeta, type AppClient } from '@smart-wardrobe/database'
import { useQuery } from '@tanstack/react-query'
import { getClient } from '../../shared/supabase'

/** Hook layer: the only place that talks to the repository. Components call this hook. */
export function useSchemaVersion(client: () => AppClient = getClient) {
  return useQuery({
    queryKey: ['app_meta', 'schema_version'],
    queryFn: async () => (await getAppMeta(client(), 'schema_version'))?.value ?? null,
    retry: false,
  })
}
