import { Button } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { AccessPanel } from './AccessPanel'
import { CapacityPanel, MembersPanel } from './MembersPanel'
import { useAdminActions, useAdminData } from './use-admin'

/** Everything an administrator may do: admission, limits, usage, suspension, roles and the audit history. No wardrobe content. */
export function AdminScreen({ auth }: { auth: ActiveAuth }) {
  const { t, i18n } = useTranslation()
  const [auditLimit, setAuditLimit] = useState(30)
  const d = useAdminData(auth.userId, auditLimit)
  const a = useAdminActions(auth.userId)
  if (auth.account.membership.role !== 'admin') {
    return (
      <section className="mx-auto max-w-xl p-4" data-testid="admin-denied">
        <p role="alert">{t('admin.notAdmin')}</p>
        <Link to="/profile" className="underline">
          {t('admin.back')}
        </Link>
      </section>
    )
  }
  const nameOf = (id: string | null) => d.members.data?.find((m) => m.userId === id)?.email ?? id ?? ''
  return (
    <section className="mx-auto flex max-w-xl flex-col gap-6 p-4" aria-labelledby="adm-h">
      <Link to="/profile" className="min-h-11 text-sm underline">
        {t('admin.back')}
      </Link>
      <h1 id="adm-h" className="font-display text-2xl">
        {t('admin.title')}
      </h1>
      {a.error ? (
        <p role="alert" data-testid="admin-error">
          {t(`admin.error.${a.error}`)}
        </p>
      ) : null}
      {d.capacity.isError || d.members.isError ? <p role="alert">{t('admin.error.failed')}</p> : null}
      {d.capacity.data ? <CapacityPanel cap={d.capacity.data} a={a} /> : null}
      {d.members.data ? <MembersPanel members={d.members.data} selfId={auth.userId} a={a} /> : null}
      <AccessPanel allowlist={d.allowlist.data ?? []} invitations={d.invitations.data ?? []} a={a} />
      <section aria-labelledby="adm-aud" className="flex flex-col gap-2" data-testid="admin-audit">
        <h2 id="adm-aud" className="font-display text-lg">
          {t('admin.audit.title')}
        </h2>
        <ul className="flex flex-col gap-1 text-sm">
          {(d.audit.data ?? []).map((e) => (
            <li key={e.id} data-testid="audit-item" data-action={e.action}>
              <span className="text-muted">{new Date(e.at).toLocaleString(i18n.language)}</span>{' '}
              {t(`admin.audit.actions.${e.action}`, { defaultValue: e.action })}{' '}
              <span className="break-all">{nameOf(e.target)}</span>
              {e.actor ? <span className="text-muted"> · {e.actor}</span> : null}
            </li>
          ))}
        </ul>
        {(d.audit.data?.length ?? 0) >= auditLimit ? (
          <div>
            <Button onClick={() => setAuditLimit((n) => n + 30)} data-testid="audit-more">
              {t('admin.audit.more')}
            </Button>
          </div>
        ) : null}
      </section>
    </section>
  )
}
