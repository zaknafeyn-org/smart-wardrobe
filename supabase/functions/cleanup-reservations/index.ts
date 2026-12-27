import { createClient } from 'npm:@supabase/supabase-js@2'
import { cleanupAssets, cleanupExpired, type ObjectStore } from '../_shared/upload.ts'

// Invoked by a scheduler (hosted: pg_cron or a Supabase scheduled invocation; see docs/PROGRESS.md). Service credential only.
Deno.serve(async (req) => {
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  if ((req.headers.get('authorization') ?? '') !== `Bearer ${service}`)
    return new Response('forbidden', { status: 403 })
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, service, { auth: { persistSession: false } })
  const bucket = sb.storage.from('wardrobe')
  const store: ObjectStore = {
    async size(key) {
      const slash = key.lastIndexOf('/')
      const { data, error } = await bucket.list(key.slice(0, slash), {
        search: key.slice(slash + 1),
        limit: 5,
      })
      if (error) throw error
      const hit = data.find((o) => o.name === key.slice(slash + 1))
      return hit ? Number((hit.metadata as { size?: number } | null)?.size ?? -1) : null
    },
    put: () => Promise.reject(new Error('cleanup never writes')),
    async remove(keys) {
      const { error } = await bucket.remove(keys)
      if (error) throw error
    },
  }
  const result = await cleanupExpired({
    store,
    db: {
      async claim(limit) {
        const { data, error } = await sb.rpc('claim_expired_reservations', { p_limit: limit })
        if (error) throw error
        return data
      },
      async release(id) {
        const { error } = await sb.rpc('release_reservation', { res: id })
        if (error) throw error
      },
    },
  })
  const assets = await cleanupAssets({
    store,
    db: {
      async claim(limit) {
        const { data, error } = await sb.rpc('claim_pending_assets', { p_limit: limit })
        if (error) throw error
        return data
      },
      async release(id) {
        const { error } = await sb.rpc('release_asset', { p_asset: id })
        if (error) throw error
      },
    },
  })
  return Response.json({ ...result, assets }, { headers: { 'Cache-Control': 'no-store' } })
})
