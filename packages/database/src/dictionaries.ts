import type { AppClient } from './client'
import { DataError, toDataError } from './errors'

export type DictionaryKind = 'tags' | 'locations' | 'colors'
export interface DictionaryEntry {
  id: string
  label: string
  hex: string | null
}

export async function listDictionary(c: AppClient, kind: DictionaryKind): Promise<DictionaryEntry[]> {
  if (kind === 'colors') {
    const { data, error } = await c.from('colors').select('id, label, hex').order('normalized')
    if (error) throw new DataError('request_failed')
    return data
  }
  const { data, error } = await c.from(kind).select('id, label').order('normalized')
  if (error) throw new DataError('request_failed')
  return data.map((r) => ({ ...r, hex: null }))
}

export async function addEntry(
  c: AppClient,
  kind: DictionaryKind,
  owner: string,
  label: string,
  hex?: string,
): Promise<void> {
  const l = label.trim()
  const { error } =
    kind === 'colors'
      ? await c.from('colors').insert({ owner, label: l, hex: hex?.trim() || null })
      : await c.from(kind).insert({ owner, label: l })
  if (error) throw toDataError(error)
}
export async function renameEntry(
  c: AppClient,
  kind: DictionaryKind,
  id: string,
  label: string,
  hex?: string | null,
): Promise<void> {
  const l = label.trim()
  const { error } =
    kind === 'colors'
      ? await c
          .from('colors')
          .update({ label: l, hex: hex?.trim() || null })
          .eq('id', id)
      : await c.from(kind).update({ label: l }).eq('id', id)
  if (error) throw toDataError(error)
}
export async function deleteEntry(c: AppClient, kind: DictionaryKind, id: string): Promise<void> {
  const { error } = await c.from(kind).delete().eq('id', id)
  if (error) throw toDataError(error)
}
