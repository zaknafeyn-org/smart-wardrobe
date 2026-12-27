import {
  addAllowlist,
  createInvitation,
  DataError,
  getAdminCapacity,
  listAllowlist,
  listAudit,
  listInvitations,
  listMembers,
  removeAllowlist,
  revokeInvitation,
  setDefaultLimits,
  setGlobalCeiling,
  setMemberLimits,
  setMemberRole,
  setMemberStatus,
  type Limits,
} from '@smart-wardrobe/database'
export {
  capacityLevel,
  type AdminCapacity,
  type AllowlistEntry,
  type InvitationRow,
  type Limits,
  type MemberRow,
} from '@smart-wardrobe/database'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { getClient } from '../../shared/supabase'

export const MIB = 1024 * 1024
export type AdminError =
  'forbidden' | 'invalid_input' | 'self_change' | 'last_admin' | 'not_active' | 'not_found' | 'failed'
const KNOWN: AdminError[] = [
  'forbidden',
  'invalid_input',
  'self_change',
  'last_admin',
  'not_active',
  'not_found',
]
const toError = (e: unknown): AdminError =>
  e instanceof DataError && (KNOWN as string[]).includes(e.code) ? (e.code as AdminError) : 'failed'

/** Reads for the administration screens. Every read is an admin-only server function or an admin-only policy. */
export function useAdminData(userId: string, auditLimit: number) {
  const q = (k: string) => ['admin', userId, k]
  const members = useQuery({
    queryKey: q('members'),
    queryFn: () => listMembers(getClient()),
    staleTime: 15_000,
  })
  const capacity = useQuery({
    queryKey: q('capacity'),
    queryFn: () => getAdminCapacity(getClient()),
    staleTime: 15_000,
  })
  const allowlist = useQuery({
    queryKey: q('allowlist'),
    queryFn: () => listAllowlist(getClient()),
    staleTime: 15_000,
  })
  const invitations = useQuery({
    queryKey: q('invitations'),
    queryFn: () => listInvitations(getClient()),
    staleTime: 15_000,
  })
  const audit = useQuery({
    queryKey: [...q('audit'), auditLimit],
    queryFn: () => listAudit(getClient(), auditLimit),
    staleTime: 15_000,
  })
  return { members, capacity, allowlist, invitations, audit }
}

export function useAdminActions(userId: string) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AdminError | null>(null)
  /** The invitation address, shown once: only a digest is stored. */
  const [invite, setInvite] = useState<{ email: string; url: string } | null>(null)

  const run = useCallback(
    async (f: () => Promise<unknown>): Promise<boolean> => {
      setBusy(true)
      setError(null)
      try {
        await f()
        await qc.invalidateQueries({ queryKey: ['admin', userId] })
        return true
      } catch (e) {
        setError(toError(e))
        return false
      } finally {
        setBusy(false)
      }
    },
    [qc, userId],
  )
  const c = getClient
  return {
    busy,
    error,
    invite,
    dismissInvite: () => setInvite(null),
    addAllowlist: (email: string, role: 'user' | 'admin') => run(() => addAllowlist(c(), email, role)),
    removeAllowlist: (email: string) => run(() => removeAllowlist(c(), email)),
    setLimits: (id: string, l: Limits) => run(() => setMemberLimits(c(), id, l)),
    setDefaults: (l: Limits) => run(() => setDefaultLimits(c(), l)),
    setGlobal: (items: number, bytes: number) => run(() => setGlobalCeiling(c(), items, bytes)),
    setRole: (id: string, role: 'user' | 'admin') => run(() => setMemberRole(c(), id, role)),
    setStatus: (id: string, status: 'active' | 'suspended') => run(() => setMemberStatus(c(), id, status)),
    revokeInvitation: (id: string) => run(() => revokeInvitation(c(), id)),
    invite_: (email: string) =>
      run(async () => {
        const token = await createInvitation(c(), email)
        setInvite({ email, url: `${window.location.origin}/?invite=${token}` })
      }),
  }
}
export type AdminActions = ReturnType<typeof useAdminActions>

export const toMib = (bytes: number) => Math.round((bytes / MIB) * 10) / 10
