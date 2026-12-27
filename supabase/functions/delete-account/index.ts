import { createClient } from 'npm:@supabase/supabase-js@2'
import { handleDelete, type Caller } from '../_shared/account.ts'
import { adapters } from '../_shared/account-adapters.ts'

Deno.serve((req) => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  return handleDelete(req, {
    ...adapters(sb),
    now: () => Math.floor(Date.now() / 1000),
    async caller(token): Promise<Caller | null> {
      const { data, error } = await sb.auth.getUser(token) // the Auth server verifies the signature and the session
      if (error || !data.user?.email) return null
      const claims = JSON.parse(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as {
        amr?: { timestamp?: number }[]
      }
      return {
        id: data.user.id,
        email: data.user.email,
        signedInAt: (claims.amr ?? []).map((m) => Number(m.timestamp ?? 0)),
      }
    },
  })
})
