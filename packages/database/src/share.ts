import type { AppClient } from './client'
import { DataError, toDataError } from './errors'

/** What a link may reveal besides the image. Nothing outside this list can ever be enabled. */
export const SHARE_FIELDS = [
  'name',
  'description',
  'tags',
  'mood',
  'occasion',
  'seasons',
  'garment_names',
  'brands',
  'sizes',
] as const
export type ShareField = (typeof SHARE_FIELDS)[number]
export const DEFAULT_SHARE_FIELDS: readonly ShareField[] = ['name', 'description']

const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
/** 32 random bytes, 43 characters. Made here and shown once; the server only ever receives its SHA-256. */
export const newSecret = (): string => b64url(crypto.getRandomValues(new Uint8Array(32)))
export async function digestOf(secret: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret)))
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('')
}

export interface ShareLink {
  id: string
  outfit: string
  fields: ShareField[]
  allowDownload: boolean
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}
export type LinkStatus = 'active' | 'expired' | 'revoked'
export const linkStatus = (l: Pick<ShareLink, 'expiresAt' | 'revokedAt'>, now = Date.now()): LinkStatus =>
  l.revokedAt ? 'revoked' : l.expiresAt && Date.parse(l.expiresAt) <= now ? 'expired' : 'active'

export interface CreateShare {
  outfit: string
  fields: readonly ShareField[]
  allowDownload: boolean
  expiresAt: string | null
}
/** Creates a link and returns its secret, which exists nowhere else and cannot be shown again. */
export async function createShareLink(c: AppClient, s: CreateShare): Promise<{ id: string; secret: string }> {
  const secret = newSecret()
  const { data, error } = await c.rpc('create_share_link', {
    p_outfit: s.outfit,
    p_digest: await digestOf(secret),
    p_fields: [...s.fields],
    p_download: s.allowDownload,
    p_expires: s.expiresAt as string,
  })
  if (error) throw toDataError(error)
  return { id: data as string, secret }
}
export async function listShareLinks(c: AppClient, outfit: string): Promise<ShareLink[]> {
  const { data, error } = await c
    .from('share_links')
    .select('id, outfit, fields, allow_download, expires_at, revoked_at, created_at')
    .eq('outfit', outfit)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw new DataError('request_failed')
  return data.map((r) => ({
    id: r.id,
    outfit: r.outfit,
    fields: r.fields as ShareField[],
    allowDownload: r.allow_download,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    createdAt: r.created_at,
  }))
}
export async function revokeShareLink(c: AppClient, id: string): Promise<void> {
  const { error } = await c.rpc('revoke_share_link', { p_id: id })
  if (error) throw toDataError(error)
}

// ---------------------------------------------------------------- the anonymous side
export interface PublicGarment {
  name?: string
  brand?: string
  size?: string
}
export type PublicShare =
  | {
      state: 'ready'
      ratio: '4:5' | '1:1' | '5:4'
      download: boolean
      stamp: string
      name?: string | null
      description?: string | null
      mood?: string | null
      occasion?: string | null
      seasons?: string[]
      tags?: string[]
      garments?: PublicGarment[]
    }
  | { state: 'refreshing' | 'unavailable' | 'throttled' | 'error' }

const call = (base: string, secret: string, rendition: 'meta' | 'image') =>
  fetch(`${base}/functions/v1/resolve-share`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: secret, rendition }),
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
  })
const stateOf = (status: number): 'refreshing' | 'unavailable' | 'throttled' | 'error' =>
  status === 429 ? 'throttled' : status === 409 ? 'refreshing' : status === 404 ? 'unavailable' : 'error'

export async function openShare(base: string, secret: string): Promise<PublicShare> {
  try {
    const r = await call(base, secret, 'meta')
    const body = (await r.json().catch(() => null)) as PublicShare | null
    return body && typeof body.state === 'string' && r.status < 300 ? body : { state: stateOf(r.status) }
  } catch {
    return { state: 'error' }
  }
}
/** The flattened picture, as bytes, or why there is none. */
export async function openShareImage(base: string, secret: string): Promise<Blob | { state: string }> {
  try {
    const r = await call(base, secret, 'image')
    if (r.status === 200 && r.headers.get('content-type') === 'image/webp') return await r.blob()
    return { state: stateOf(r.status) }
  } catch {
    return { state: 'error' }
  }
}
