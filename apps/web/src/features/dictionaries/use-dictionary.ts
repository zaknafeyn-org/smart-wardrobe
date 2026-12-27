import {
  addEntry,
  deleteEntry,
  listDictionary,
  renameEntry,
  type DictionaryKind,
} from '@smart-wardrobe/database'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getClient } from '../../shared/supabase'

export function useDictionary(userId: string, kind: DictionaryKind) {
  return useQuery({
    queryKey: ['dictionary', userId, kind],
    queryFn: () => listDictionary(getClient(), kind),
  })
}

export function useDictionaryActions(userId: string, kind: DictionaryKind) {
  const qc = useQueryClient()
  const run = async <T>(f: () => Promise<T>): Promise<T> => {
    try {
      return await f()
    } finally {
      await qc.invalidateQueries({ queryKey: ['dictionary', userId, kind] })
    }
  }
  return {
    add: (label: string, hex?: string) => run(() => addEntry(getClient(), kind, userId, label, hex)),
    rename: (id: string, label: string, hex?: string | null) =>
      run(() => renameEntry(getClient(), kind, id, label, hex)),
    remove: (id: string) => run(() => deleteEntry(getClient(), kind, id)),
  }
}

export type { DictionaryKind } from '@smart-wardrobe/database'
export type { DictionaryEntry } from '@smart-wardrobe/database'
