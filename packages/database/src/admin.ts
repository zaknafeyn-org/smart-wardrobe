import type { AppClient } from './client'
import { toDataError } from './errors'

export interface Limits {
  items: number
  bytes: number
  outfits: number
  links: number
}
export interface MemberRow {
  userId: string
  email: string
  firstName: string | null
  lastName: string | null
  role: 'user' | 'admin'
  status: 'active' | 'suspended' | 'deleting'
  source: 'allowlist' | 'invitation'
  activatedAt: string
  limits: Limits
  usage: Limits
}
export interface AdminCapacity {
  global: {
    maxItems: number
    maxBytes: number
    storedItems: number
    storedBytes: number
    reservedItems: number
    reservedBytes: number
  }
  defaults: Limits
}
export interface AuditRow {
  id: number
  at: string
  action: string
  target: string | null
  actor: string | null
  details: Record<string, unknown>
}
export interface AllowlistEntry {
  email: string
  role: 'user' | 'admin'
}
export interface InvitationRow {
  id: string
  email: string
  issuedAt: string
  expiresAt: string
  consumedAt: string | null
  revokedAt: string | null
}

/** How full the global ceiling is, counting what is stored and what is reserved. */
export type CapacityLevel = 'ok' | 'warn' | 'critical'
export function capacityLevel(c: AdminCapacity['global']): { percent: number; level: CapacityLevel } {
  const byBytes = c.maxBytes > 0 ? (c.storedBytes + c.reservedBytes) / c.maxBytes : 1
  const byItems = c.maxItems > 0 ? (c.storedItems + c.reservedItems) / c.maxItems : 1
  const percent = Math.round(Math.max(byBytes, byItems) * 100)
  return { percent, level: percent >= 90 ? 'critical' : percent >= 80 ? 'warn' : 'ok' }
}

async function rpc<T>(client: AppClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (
    client.rpc as unknown as (
      f: string,
      a: object,
    ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>
  )(fn, args)
  if (error) throw toDataError(error)
  return data as T
}

export const listMembers = (c: AppClient) => rpc<MemberRow[]>(c, 'admin_members')
export const getAdminCapacity = (c: AppClient) => rpc<AdminCapacity>(c, 'admin_capacity')
export const listAudit = (c: AppClient, limit = 50, before?: number) =>
  rpc<AuditRow[]>(c, 'admin_audit', { p_limit: limit, p_before: before ?? null })
export const addAllowlist = (c: AppClient, email: string, role: 'user' | 'admin' = 'user') =>
  rpc<void>(c, 'admin_add_allowlist', { p_email: email, p_role: role })
export const removeAllowlist = (c: AppClient, email: string) =>
  rpc<void>(c, 'admin_remove_allowlist', { p_email: email })
export const setMemberLimits = (c: AppClient, userId: string, l: Limits) =>
  rpc<void>(c, 'admin_set_quota', {
    p_user: userId,
    p_items: l.items,
    p_bytes: l.bytes,
    p_outfits: l.outfits,
    p_links: l.links,
  })
export const setDefaultLimits = (c: AppClient, l: Limits) =>
  rpc<void>(c, 'admin_set_defaults', {
    p_items: l.items,
    p_bytes: l.bytes,
    p_outfits: l.outfits,
    p_links: l.links,
  })
export const setGlobalCeiling = (c: AppClient, items: number, bytes: number) =>
  rpc<void>(c, 'admin_set_global', { p_items: items, p_bytes: bytes })
export const setMemberRole = (c: AppClient, userId: string, role: 'user' | 'admin') =>
  rpc<void>(c, 'admin_set_role', { p_user: userId, p_role: role })
export const setMemberStatus = (c: AppClient, userId: string, status: 'active' | 'suspended') =>
  rpc<void>(c, 'admin_set_status', { p_user: userId, p_status: status })
/** The invitation token, shown once; only its digest is stored. */
export const createInvitation = (c: AppClient, email: string) =>
  rpc<string>(c, 'create_invitation', { invitee_email: email })
export const revokeInvitation = (c: AppClient, id: string) =>
  rpc<void>(c, 'revoke_invitation', { invitation_id: id })

export async function listAllowlist(c: AppClient): Promise<AllowlistEntry[]> {
  const { data, error } = await c
    .from('allowlist')
    .select('email_normalized, initial_role')
    .order('email_normalized')
  if (error) throw toDataError(error)
  return (data ?? []).map((r) => ({ email: r.email_normalized, role: r.initial_role as 'user' | 'admin' }))
}
export async function listInvitations(c: AppClient): Promise<InvitationRow[]> {
  const { data, error } = await c
    .from('invitations')
    .select('id, email_normalized, issued_at, expires_at, consumed_at, revoked_at')
    .order('issued_at', { ascending: false })
    .limit(50)
  if (error) throw toDataError(error)
  return (data ?? []).map((r) => ({
    id: r.id,
    email: r.email_normalized,
    issuedAt: r.issued_at,
    expiresAt: r.expires_at,
    consumedAt: r.consumed_at,
    revokedAt: r.revoked_at,
  }))
}
