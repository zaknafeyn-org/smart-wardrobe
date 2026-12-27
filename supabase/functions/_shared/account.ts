// Permanent account deletion. The handler is plain functions over injected dependencies so it can be tested without Deno.

export const FRESH_SECONDS = 300
const HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'X-Content-Type-Options': 'nosniff',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS })

export interface Caller {
  id: string
  email: string
  /** Unix seconds of every sign-in method used by the session: the token's `amr` claim. */
  signedInAt: number[]
}
export interface ErasureDeps {
  /** Starts or resumes the deletion: 'started' | 'resumed' | 'gone'. Throws 'sole_admin' or 'not_active'. */
  begin(uid: string): Promise<string>
  /** Every object key under the owner's folder. */
  list(uid: string): Promise<string[]>
  remove(keys: string[]): Promise<void>
  finish(uid: string): Promise<void>
  deleteUser(uid: string): Promise<void>
}
export interface AccountDeps extends ErasureDeps {
  caller(token: string): Promise<Caller | null>
  now(): number
}

/**
 * Everything after `begin`. Each step is safe to repeat: removal lists again until the folder is empty, finishing a deleted
 * membership does nothing, and deleting a missing identity is not an error.
 */
export async function erase(uid: string, d: ErasureDeps): Promise<void> {
  for (let round = 0; round < 5; round++) {
    const keys = await d.list(uid)
    if (keys.length === 0) break
    await d.remove(keys)
  }
  if ((await d.list(uid)).length > 0) throw new Error('storage_not_empty') // never correct the books on an unconfirmed removal
  await d.finish(uid)
  await d.deleteUser(uid)
}

/** The last sign-in, newest first. */
export const lastSignIn = (c: Caller) => (c.signedInAt.length ? Math.max(...c.signedInAt) : 0)

export async function handleDelete(req: Request, d: AccountDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '')
  if (!token) return json({ error: 'unauthenticated' }, 401)
  let confirm: string
  try {
    const text = await req.text()
    if (text.length > 1024) return json({ error: 'invalid' }, 400)
    confirm = String((JSON.parse(text) as { confirm?: unknown }).confirm ?? '')
  } catch {
    return json({ error: 'invalid' }, 400)
  }
  let caller: Caller | null
  try {
    caller = await d.caller(token)
  } catch {
    return json({ error: 'failed' }, 503)
  }
  if (!caller) return json({ error: 'unauthenticated' }, 401)
  if (d.now() - lastSignIn(caller) > FRESH_SECONDS) return json({ error: 'reauth_required' }, 401)
  if (confirm.trim().toLowerCase() !== caller.email.trim().toLowerCase())
    return json({ error: 'confirm_mismatch' }, 422)
  try {
    await d.begin(caller.id)
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e)
    if (m.includes('sole_admin')) return json({ error: 'sole_admin' }, 409)
    if (m.includes('not_active')) return json({ error: 'not_active' }, 403)
    return json({ error: 'failed' }, 503)
  }
  try {
    await erase(caller.id, d)
    return json({ state: 'deleted' })
  } catch {
    // Access is already revoked; the scheduled cleanup finishes the job.
    return json({ state: 'pending' }, 202)
  }
}
