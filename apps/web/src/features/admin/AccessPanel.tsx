import { Button } from '@smart-wardrobe/ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AdminActions, AllowlistEntry, InvitationRow } from './use-admin'

const field = 'min-h-11 rounded-card border border-line bg-surface px-3'

export function AccessPanel({
  allowlist,
  invitations,
  a,
}: {
  allowlist: AllowlistEntry[]
  invitations: InvitationRow[]
  a: AdminActions
}) {
  const { t, i18n } = useTranslation()
  const [mail, setMail] = useState('')
  const [role, setRole] = useState<'user' | 'admin'>('user')
  const [inviteMail, setInviteMail] = useState('')
  const [copied, setCopied] = useState(false)
  const day = (iso: string) => new Date(iso).toLocaleDateString(i18n.language)
  const state = (i: InvitationRow) =>
    i.consumedAt ? 'used' : i.revokedAt ? 'revoked' : new Date(i.expiresAt) < new Date() ? 'expired' : 'open'
  return (
    <section aria-labelledby="adm-acc" className="flex flex-col gap-3" data-testid="admin-access">
      <h2 id="adm-acc" className="font-display text-lg">
        {t('admin.access.title')}
      </h2>
      <h3 className="text-sm font-medium">{t('admin.access.allowlist')}</h3>
      <p className="text-xs text-muted">{t('admin.access.allowlistHint')}</p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void a.addAllowlist(mail, role).then((ok) => ok && setMail(''))
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('admin.access.email')}</span>
          <input
            type="email"
            required
            value={mail}
            onChange={(e) => setMail(e.target.value)}
            className={field}
            data-testid="allow-email"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('admin.access.role')}</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as 'user' | 'admin')}
            className={field}
            data-testid="allow-role"
          >
            <option value="user">{t('admin.members.role.user')}</option>
            <option value="admin">{t('admin.members.role.admin')}</option>
          </select>
        </label>
        <Button type="submit" disabled={a.busy} data-testid="allow-add">
          {t('admin.access.add')}
        </Button>
      </form>
      <ul className="flex flex-col gap-1" data-testid="allow-list">
        {allowlist.map((e) => (
          <li
            key={e.email}
            className="flex flex-wrap items-center gap-2 text-sm"
            data-testid="allow-item"
            data-email={e.email}
          >
            <span className="break-all">{e.email}</span>
            <span className="text-muted">{t(`admin.members.role.${e.role}`)}</span>
            <Button
              disabled={a.busy}
              onClick={() => void a.removeAllowlist(e.email)}
              data-testid="allow-remove"
            >
              {t('admin.access.remove')}
            </Button>
          </li>
        ))}
      </ul>

      <h3 className="text-sm font-medium">{t('admin.access.invitations')}</h3>
      <p className="text-xs text-muted">{t('admin.access.inviteHint')}</p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          setCopied(false)
          void a.invite_(inviteMail).then((ok) => ok && setInviteMail(''))
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('admin.access.email')}</span>
          <input
            type="email"
            required
            value={inviteMail}
            onChange={(e) => setInviteMail(e.target.value)}
            className={field}
            data-testid="invite-email"
          />
        </label>
        <Button type="submit" disabled={a.busy} data-testid="invite-create">
          {t('admin.access.invite')}
        </Button>
      </form>
      {a.invite ? (
        <div
          className="flex flex-col gap-2 rounded-card border border-line bg-surface p-2"
          data-testid="invite-created"
        >
          <label htmlFor="invite-url" className="text-sm">
            {t('admin.access.inviteFor', { email: a.invite.email })}
          </label>
          <input
            id="invite-url"
            readOnly
            value={a.invite.url}
            className={`${field} text-sm`}
            data-testid="invite-url"
            onFocus={(e) => e.currentTarget.select()}
          />
          <p className="text-xs text-muted">{t('admin.access.inviteOnce')}</p>
          <div className="flex gap-2">
            <Button
              variant="primary"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(a.invite?.url ?? '')
                  .then(() => setCopied(true))
                  .catch(() => undefined)
              }
              data-testid="invite-copy"
            >
              {copied ? t('admin.access.copied') : t('admin.access.copy')}
            </Button>
            <Button onClick={a.dismissInvite}>{t('admin.access.done')}</Button>
          </div>
        </div>
      ) : null}
      <ul className="flex flex-col gap-1" data-testid="invite-list">
        {invitations.map((i) => (
          <li
            key={i.id}
            className="flex flex-wrap items-center gap-2 text-sm"
            data-testid="invite-item"
            data-state={state(i)}
          >
            <span className="break-all">{i.email}</span>
            <span className="text-muted">
              {t(`admin.access.state.${state(i)}`)} · {t('admin.access.expires', { date: day(i.expiresAt) })}
            </span>
            {state(i) === 'open' ? (
              <Button
                disabled={a.busy}
                onClick={() => void a.revokeInvitation(i.id)}
                data-testid="invite-revoke"
              >
                {t('admin.access.revoke')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
