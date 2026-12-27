import { Button } from '@smart-wardrobe/ui'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { linkStatus, SHARE_FIELDS, useShareLinks, type Expiry } from './use-share-links'

const EXPIRIES: Expiry[] = ['never', '1d', '7d', '30d']

/** Links to the published version of one outfit: choose what each shows, copy it once, revoke any time. */
export function ShareLinks({
  userId,
  outfitId,
  published,
}: {
  userId: string
  outfitId: string
  published: boolean
}) {
  const { t, i18n } = useTranslation()
  const s = useShareLinks(userId, outfitId, published)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const when = (iso: string) => new Date(iso).toLocaleDateString(i18n.language)

  if (!published) return null
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(s.created?.url ?? '')
      setCopied(true)
    } catch {
      field.current?.select() // no clipboard permission: the text is selected for a manual copy
    }
  }
  return (
    <section
      aria-labelledby="share-h"
      className="flex flex-col gap-3 rounded-card border border-line p-3"
      data-testid="share-links"
    >
      <h2 id="share-h" className="text-sm font-medium">
        {t('share.manage.title')}
      </h2>
      <p className="text-xs text-muted">{t('share.manage.hint')}</p>

      {s.created ? (
        <div
          className="flex flex-col gap-2 rounded-card border border-line bg-surface p-2"
          data-testid="share-created"
        >
          <label htmlFor="share-url" className="text-sm">
            {t('share.manage.createdTitle')}
          </label>
          <input
            id="share-url"
            ref={field}
            readOnly
            value={s.created.url}
            data-testid="share-url"
            className="min-h-11 rounded-card border border-line bg-bg px-2 text-sm"
            onFocus={(e) => e.currentTarget.select()}
          />
          <p className="text-xs text-muted">{t('share.manage.once')}</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => void copy()} data-testid="share-copy">
              {copied ? t('share.manage.copied') : t('share.manage.copy')}
            </Button>
            <Button
              onClick={() => {
                setCopied(false)
                s.dismiss()
              }}
            >
              {t('share.manage.done')}
            </Button>
          </div>
        </div>
      ) : null}

      <fieldset className="flex flex-col gap-1" data-testid="share-fields">
        <legend className="text-sm">{t('share.manage.fields')}</legend>
        <p className="text-xs text-muted">{t('share.manage.imageAlways')}</p>
        {SHARE_FIELDS.map((f) => (
          <label key={f} className="inline-flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={s.draft.fields.includes(f)}
              onChange={() => s.toggle(f)}
              className="size-5"
              data-testid={`share-field-${f}`}
            />
            {t(`share.manage.field.${f}`)}
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-muted" data-testid="share-warning">
        {t('share.manage.warning')}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex min-h-11 items-center gap-2 text-sm">
          {t('share.manage.expiry')}
          <select
            value={s.draft.expiry}
            onChange={(e) => s.setDraft((d) => ({ ...d, expiry: e.target.value as Expiry }))}
            className="min-h-11 rounded-card border border-line bg-bg px-2"
            data-testid="share-expiry"
          >
            {EXPIRIES.map((x) => (
              <option key={x} value={x}>
                {t(`share.manage.expiries.${x}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={s.draft.allowDownload}
            onChange={(e) => s.setDraft((d) => ({ ...d, allowDownload: e.target.checked }))}
            className="size-5"
            data-testid="share-allow-download"
          />
          {t('share.manage.download')}
        </label>
      </div>
      <div>
        <Button
          variant="primary"
          disabled={s.busy}
          onClick={() => {
            setCopied(false)
            void s.create()
          }}
          data-testid="share-create"
        >
          {t('share.manage.create')}
        </Button>
      </div>
      {s.error ? (
        <p role="alert" data-testid="share-error">
          {t(`share.manage.error.${s.error}`)}
        </p>
      ) : null}

      <ul className="flex flex-col gap-2" data-testid="share-list">
        {s.links.map((l) => {
          const status = linkStatus(l)
          return (
            <li
              key={l.id}
              className="flex flex-col gap-1 rounded-card border border-line p-2 text-sm"
              data-testid="share-item"
              data-status={status}
            >
              <span>
                {t('share.manage.createdOn', { date: when(l.createdAt) })} ·{' '}
                <strong>{t(`share.manage.status.${status}`)}</strong>
                {l.expiresAt && status === 'active'
                  ? ` · ${t('share.manage.expiresOn', { date: when(l.expiresAt) })}`
                  : ''}
              </span>
              <span className="text-muted">
                {[t('share.manage.image'), ...l.fields.map((f) => t(`share.manage.field.${f}`))].join(', ')}
                {l.allowDownload ? ` · ${t('share.manage.download')}` : ''}
              </span>
              {status !== 'revoked' ? (
                confirming === l.id ? (
                  <span className="flex flex-wrap items-center gap-2" data-testid="share-confirm">
                    {t('share.manage.revokeAsk')}
                    <Button
                      variant="primary"
                      disabled={s.busy}
                      data-testid="share-revoke-yes"
                      onClick={() => {
                        setConfirming(null)
                        void s.revoke(l.id)
                      }}
                    >
                      {t('share.manage.revokeYes')}
                    </Button>
                    <Button onClick={() => setConfirming(null)}>{t('share.manage.cancel')}</Button>
                  </span>
                ) : (
                  <span>
                    <Button onClick={() => setConfirming(l.id)} data-testid="share-revoke">
                      {t('share.manage.revoke')}
                    </Button>
                  </span>
                )
              ) : null}
            </li>
          )
        })}
        {!s.loading && s.links.length === 0 ? (
          <li className="text-sm text-muted">{t('share.manage.none')}</li>
        ) : null}
      </ul>
    </section>
  )
}
