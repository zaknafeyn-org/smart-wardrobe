import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { ErasureDeps } from './account.ts'

/** Service-role adapters: the database functions, the Storage API and the Auth admin API. */
export function adapters(sb: SupabaseClient): ErasureDeps {
  const bucket = sb.storage.from('wardrobe')
  const walk = async (prefix: string): Promise<string[]> => {
    const out: string[] = []
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await bucket.list(prefix, { limit: 100, offset })
      if (error) throw error
      for (const o of data) {
        // a folder has no id; files do
        if (o.id) out.push(`${prefix}/${o.name}`)
        else out.push(...(await walk(`${prefix}/${o.name}`)))
      }
      if (data.length < 100) return out
    }
  }
  return {
    async begin(uid) {
      const { data, error } = await sb.rpc('begin_account_deletion', { p_user: uid })
      if (error) throw new Error(error.message.trim())
      return data as string
    },
    list: (uid) => walk(uid),
    async remove(keys) {
      for (let i = 0; i < keys.length; i += 100) {
        const { error } = await bucket.remove(keys.slice(i, i + 100))
        if (error) throw error
      }
    },
    async finish(uid) {
      const { error } = await sb.rpc('finish_account_deletion', { p_user: uid })
      if (error) throw new Error(error.message.trim())
    },
    async deleteUser(uid) {
      const { error } = await sb.auth.admin.deleteUser(uid)
      if (error && !/not.?found/i.test(error.message)) throw error
    },
  }
}
