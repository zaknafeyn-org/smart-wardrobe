import type { AppClient } from './client'

export type DeleteResult =
  | { state: 'deleted' }
  | { state: 'pending' }
  | {
      state: 'refused'
      reason:
        'reauth_required' | 'confirm_mismatch' | 'sole_admin' | 'not_active' | 'unauthenticated' | 'failed'
    }

/** Unix seconds of the newest sign-in recorded in the access token (its `amr` claim), or 0. */
export function lastSignInAt(accessToken: string | null | undefined): number {
  try {
    const part = accessToken?.split('.')[1]
    if (!part) return 0
    const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as {
      amr?: { timestamp?: number }[]
    }
    return Math.max(0, ...(claims.amr ?? []).map((m) => Number(m.timestamp ?? 0)))
  } catch {
    return 0
  }
}
/** The server accepts a sign-in up to this old. The screen asks for a new one before it gets that close. */
export const FRESH_SECONDS = 300
export const isFresh = (signedInAt: number, nowSeconds = Math.floor(Date.now() / 1000)) =>
  signedInAt > 0 && nowSeconds - signedInAt < FRESH_SECONDS - 30

const REASONS = [
  'reauth_required',
  'confirm_mismatch',
  'sole_admin',
  'not_active',
  'unauthenticated',
] as const
/** Asks the server to delete the signed-in account. The server checks the sign-in age and the typed email again. */
export async function deleteAccount(client: AppClient, base: string, confirm: string): Promise<DeleteResult> {
  const { data } = await client.auth.getSession()
  const token = data.session?.access_token
  if (!token) return { state: 'refused', reason: 'unauthenticated' }
  try {
    const r = await fetch(`${base}/functions/v1/delete-account`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm }),
      cache: 'no-store',
      credentials: 'omit',
    })
    const body = (await r.json().catch(() => ({}))) as { state?: string; error?: string }
    if (r.ok && body.state === 'deleted') return { state: 'deleted' }
    if (r.status === 202 && body.state === 'pending') return { state: 'pending' }
    const reason = REASONS.find((x) => x === body.error)
    return { state: 'refused', reason: reason ?? 'failed' }
  } catch {
    return { state: 'refused', reason: 'failed' }
  }
}
