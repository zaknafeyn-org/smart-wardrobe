import { createClient } from 'npm:@supabase/supabase-js@2'
import { handleShare, type Rendition } from '../_shared/share.ts'

const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

const sha256Hex = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')

Deno.serve((req) => {
  const sb = admin()
  return handleShare(req, {
    sha256Hex,
    async resolve(rendition: Rendition, digest, client) {
      const { data, error } = await sb.rpc(rendition === 'meta' ? 'resolve_share' : 'resolve_share_image', {
        p_digest: digest,
        p_client: client,
      })
      if (error) throw new Error('resolve_failed')
      return data
    },
    async fetchObject(key) {
      const { data, error } = await sb.storage.from('wardrobe').download(key)
      return error || !data ? null : new Uint8Array(await data.arrayBuffer())
    },
  })
})
