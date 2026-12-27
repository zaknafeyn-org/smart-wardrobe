import { Button } from '@smart-wardrobe/ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LimitsForm } from './LimitsForm'
import { capacityLevel, toMib, type AdminActions, type AdminCapacity, type MemberRow } from './use-admin'

export function CapacityPanel({ cap, a }: { cap: AdminCapacity; a: AdminActions }) {
  const { t } = useTranslation()
  const g = cap.global
  const { percent, level } = capacityLevel(g)
  const [items, setItems] = useState(String(g.maxItems))
  const [mib, setMib] = useState(String(toMib(g.maxBytes)))
  return (
    <section aria-labelledby="adm-cap" className="flex flex-col gap-3" data-testid="admin-capacity">
      <h2 id="adm-cap" className="font-display text-lg">
        {t('admin.capacity.title')}
      </h2>
      <p data-testid="capacity-percent" data-level={level}>
        {t('admin.capacity.used', {
          percent,
          used: toMib(g.storedBytes + g.reservedBytes),
          max: toMib(g.maxBytes),
        })}
      </p>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(percent, 100)}
        aria-label={t('admin.capacity.title')}
        className="h-2 overflow-hidden rounded-full bg-line"
      >
        <div
          className={level === 'ok' ? 'h-full bg-accent' : 'h-full bg-danger'}
          style={{ width: `${Math.min(percent, 100)}%` }}
        />
      </div>
      {level !== 'ok' ? (
        <p role="alert" data-testid="capacity-warning" data-level={level}>
          {t(level === 'critical' ? 'admin.capacity.critical' : 'admin.capacity.warn', { percent })}
        </p>
      ) : null}
      <form
        className="flex flex-wrap items-end gap-2"
        aria-label={t('admin.capacity.ceiling')}
        onSubmit={(e) => {
          e.preventDefault()
          void a.setGlobal(Math.floor(Number(items)), Math.round(Number(mib) * 1048576))
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('admin.capacity.maxItems')}</span>
          <input
            type="number"
            min={0}
            value={items}
            onChange={(e) => setItems(e.target.value)}
            className="min-h-11 w-28 rounded-card border border-line bg-surface px-2"
            data-testid="global-items"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('admin.capacity.maxMib')}</span>
          <input
            type="number"
            min={0}
            value={mib}
            onChange={(e) => setMib(e.target.value)}
            className="min-h-11 w-28 rounded-card border border-line bg-surface px-2"
            data-testid="global-mib"
          />
        </label>
        <Button type="submit" disabled={a.busy} data-testid="global-save">
          {t('admin.save')}
        </Button>
      </form>
      <h3 className="text-sm font-medium">{t('admin.defaults.title')}</h3>
      <p className="text-xs text-muted">{t('admin.defaults.hint')}</p>
      <LimitsForm
        key={JSON.stringify(cap.defaults)}
        value={cap.defaults}
        onSave={a.setDefaults}
        busy={a.busy}
        testid="defaults"
        label={t('admin.defaults.title')}
      />
    </section>
  )
}

export function MembersPanel({
  members,
  selfId,
  a,
}: {
  members: MemberRow[]
  selfId: string
  a: AdminActions
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  return (
    <section aria-labelledby="adm-mem" className="flex flex-col gap-3" data-testid="admin-members">
      <h2 id="adm-mem" className="font-display text-lg">
        {t('admin.members.title')}
      </h2>
      <p className="text-xs text-muted">{t('admin.members.privacy')}</p>
      <ul className="flex flex-col gap-2">
        {members.map((m) => {
          const self = m.userId === selfId
          return (
            <li
              key={m.userId}
              className="flex flex-col gap-2 rounded-card border border-line p-3"
              data-testid="member"
              data-email={m.email}
              data-status={m.status}
              data-role={m.role}
            >
              <div className="flex flex-wrap items-baseline gap-2">
                <strong className="break-all">{m.email}</strong>
                <span className="text-sm text-muted">
                  {t(`admin.members.role.${m.role}`)} · {t(`admin.members.status.${m.status}`)}
                  {self ? ` · ${t('admin.members.you')}` : ''}
                </span>
              </div>
              <p className="text-sm text-muted" data-testid="member-usage">
                {t('admin.members.usage', {
                  items: m.usage.items,
                  maxItems: m.limits.items,
                  mib: toMib(m.usage.bytes),
                  maxMib: toMib(m.limits.bytes),
                  outfits: m.usage.outfits,
                  maxOutfits: m.limits.outfits,
                  links: m.usage.links,
                  maxLinks: m.limits.links,
                })}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => setOpen(open === m.userId ? null : m.userId)}
                  aria-expanded={open === m.userId}
                  data-testid="member-limits"
                >
                  {t('admin.members.limits')}
                </Button>
                {!self && m.status !== 'deleting' ? (
                  <>
                    <Button
                      disabled={a.busy}
                      onClick={() => void a.setRole(m.userId, m.role === 'admin' ? 'user' : 'admin')}
                      data-testid="member-role"
                    >
                      {m.role === 'admin' ? t('admin.members.makeUser') : t('admin.members.makeAdmin')}
                    </Button>
                    {m.status === 'suspended' ? (
                      <Button
                        disabled={a.busy}
                        onClick={() => void a.setStatus(m.userId, 'active')}
                        data-testid="member-reactivate"
                      >
                        {t('admin.members.reactivate')}
                      </Button>
                    ) : confirm === m.userId ? (
                      <span className="flex items-center gap-2" data-testid="member-confirm">
                        {t('admin.members.suspendAsk')}
                        <Button
                          variant="primary"
                          disabled={a.busy}
                          data-testid="member-suspend-yes"
                          onClick={() => {
                            setConfirm(null)
                            void a.setStatus(m.userId, 'suspended')
                          }}
                        >
                          {t('admin.members.suspend')}
                        </Button>
                        <Button onClick={() => setConfirm(null)}>{t('admin.cancel')}</Button>
                      </span>
                    ) : (
                      <Button onClick={() => setConfirm(m.userId)} data-testid="member-suspend">
                        {t('admin.members.suspend')}
                      </Button>
                    )}
                  </>
                ) : null}
              </div>
              {open === m.userId ? (
                <LimitsForm
                  key={JSON.stringify(m.limits)}
                  value={m.limits}
                  onSave={(l) => a.setLimits(m.userId, l)}
                  busy={a.busy}
                  testid="member-form"
                  label={t('admin.members.limits')}
                />
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
