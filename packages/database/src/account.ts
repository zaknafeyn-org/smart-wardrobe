import type { AppClient } from './client'
import type { Database } from './types.generated'

export type Settings = Database['public']['Tables']['user_settings']['Row']
export type SettingsPatch = Partial<
  Pick<
    Settings,
    | 'locale'
    | 'theme'
    | 'borders'
    | 'card_mode'
    | 'columns_phone'
    | 'columns_tablet'
    | 'columns_desktop'
    | 'batch_size'
  >
>
export interface Account {
  membership: { role: 'user' | 'admin'; status: 'active' | 'suspended' | 'deleting' }
  profile: { email: string; firstName: string | null; lastName: string | null } | null
  settings: Settings | null
}
export interface Activation {
  status: 'active' | 'suspended' | 'deleting'
  role: 'user' | 'admin'
  created: boolean
}

/** Stable, non-leaky failures: callers translate by code. */
export class AccountError extends Error {
  constructor(readonly code: 'admission_denied' | 'request_failed') {
    super(code)
  }
}

export async function activate(client: AppClient, invitationToken?: string): Promise<Activation> {
  const { data, error } = await client.rpc(
    'activate',
    invitationToken ? { invitation_token: invitationToken } : {},
  )
  if (error) throw new AccountError(error.code === '42501' ? 'admission_denied' : 'request_failed')
  const d = data as unknown as Activation
  return { status: d.status, role: d.role, created: d.created }
}

/** Loads own membership (readable even when suspended), profile and settings. Returns null before activation. */
export async function getAccount(client: AppClient): Promise<Account | null> {
  const m = await client.from('memberships').select('role, status').maybeSingle()
  if (m.error) throw new AccountError('request_failed')
  if (!m.data) return null
  const [p, s] = await Promise.all([
    client.from('profiles').select('email_normalized, first_name, last_name').maybeSingle(),
    client.from('user_settings').select('*').maybeSingle(),
  ])
  if (p.error || s.error) throw new AccountError('request_failed')
  return {
    membership: m.data as Account['membership'],
    profile: p.data
      ? { email: p.data.email_normalized, firstName: p.data.first_name, lastName: p.data.last_name }
      : null,
    settings: s.data,
  }
}

export async function updateSettings(
  client: AppClient,
  userId: string,
  patch: SettingsPatch,
): Promise<Settings> {
  const { data, error } = await client
    .from('user_settings')
    .update(patch)
    .eq('user_id', userId)
    .select()
    .single()
  if (error) throw new AccountError('request_failed')
  return data
}

export async function updateNames(
  client: AppClient,
  userId: string,
  names: { firstName: string; lastName: string },
): Promise<void> {
  const { error } = await client
    .from('profiles')
    .update({ first_name: names.firstName.trim() || null, last_name: names.lastName.trim() || null })
    .eq('user_id', userId)
  if (error) throw new AccountError('request_failed')
}
