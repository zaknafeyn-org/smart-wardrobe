import type { AppClient } from './client'

export interface AppMeta {
  key: string
  value: string
}

export async function getAppMeta(client: AppClient, key: string): Promise<AppMeta | null> {
  const { data, error } = await client.from('app_meta').select('key, value').eq('key', key).maybeSingle()
  if (error) throw new Error(`app_meta read failed: ${error.code ?? error.message}`)
  return data
}
