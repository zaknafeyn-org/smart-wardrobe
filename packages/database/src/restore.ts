import type { AppClient } from './client'
import { DataError, toDataError } from './errors'
import type { Json } from './types.generated'

export interface RestoreMapEntry {
  kind: 'category' | 'subcategory' | 'tag' | 'location' | 'color' | 'garment' | 'outfit'
  local: string
  id: string
  created: boolean
}
export interface RestoreJob {
  job: string
  createdAt: string
  map: RestoreMapEntry[]
}
export interface RollbackResult {
  outfits: number
  garments: number
  keptGarments: number
  dictionary: number
  keptDictionary: number
}

async function call<T>(c: AppClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await c.rpc(fn as never, args as never)
  if (error) throw toDataError(error)
  return data as T
}

/** Starts the restore of one backup (by the hash of its backup.json) or returns the open one with everything it has recorded. */
export async function restoreBegin(c: AppClient, hash: string): Promise<RestoreJob> {
  const d = await call<RestoreJob>(c, 'restore_begin', { p_hash: hash })
  if (!d?.job || !Array.isArray(d.map)) throw new DataError('request_failed')
  return d
}
export const restoreDictionaries = (c: AppClient, job: string, doc: Record<string, unknown>) =>
  call<void>(c, 'restore_dictionaries', { p_job: job, p_doc: doc as Json })
export const restoreGarment = (c: AppClient, job: string, local: string, item: string, doc: object) =>
  call<string>(c, 'restore_garment', { p_job: job, p_local: local, p_item: item, p_doc: doc as Json })
export const restoreOutfit = (c: AppClient, job: string, local: string, doc: object) =>
  call<string>(c, 'restore_outfit', { p_job: job, p_local: local, p_doc: doc as Json })
export const restoreSettings = (c: AppClient, job: string, doc: object) =>
  call<void>(c, 'restore_settings', { p_job: job, p_doc: doc as Json })
export const restoreFinish = (c: AppClient, job: string) => call<void>(c, 'restore_finish', { p_job: job })
export const restoreRollback = (c: AppClient, job: string) =>
  call<RollbackResult>(c, 'restore_rollback', { p_job: job })

/** How many more outfits the member may have, from their own quota and the outfits they have. */
export async function getOutfitsLeft(c: AppClient): Promise<number> {
  const [q, n] = await Promise.all([
    c.from('user_quotas').select('max_outfits').maybeSingle(),
    c.from('outfits').select('id', { count: 'exact', head: true }),
  ])
  if (q.error || n.error || !q.data) throw new DataError('request_failed')
  return Math.max(0, q.data.max_outfits - (n.count ?? 0))
}

/** An unfinished restore of this very backup, if there is one, and how many records it has already made or mapped. */
export async function findOpenRestore(
  c: AppClient,
  hash: string,
): Promise<{ job: string; recorded: number } | null> {
  const { data, error } = await c
    .from('restore_jobs')
    .select('id')
    .eq('backup_hash', hash)
    .eq('state', 'open')
    .maybeSingle()
  if (error) throw new DataError('request_failed')
  if (!data) return null
  const n = await c.from('restore_map').select('local_id', { count: 'exact', head: true }).eq('job', data.id)
  if (n.error) throw new DataError('request_failed')
  return { job: data.id, recorded: n.count ?? 0 }
}
