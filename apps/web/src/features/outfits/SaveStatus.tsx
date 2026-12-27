import { Button } from '@smart-wardrobe/ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SyncState } from './draft-sync'

/** Says whether the work is stored and, when the server refused, what the member can do about it. */
export function SaveStatus({
  state,
  hasPublished,
  onReload,
  onCopy,
  onDiscard,
}: {
  state: SyncState
  hasPublished: boolean
  onReload: () => Promise<void>
  onCopy: () => Promise<void>
  onDiscard: () => Promise<void>
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const run = (f: () => Promise<void>) => async () => {
    setBusy(true)
    try {
      await f()
    } finally {
      setBusy(false)
    }
  }
  const s = state.status
  const line =
    s === 'saving'
      ? t('outfits.save.saving')
      : s === 'dirty'
        ? t('outfits.save.dirty')
        : s === 'retrying'
          ? t('outfits.save.retrying')
          : s === 'empty'
            ? t('outfits.save.empty')
            : state.revision > 0
              ? t(hasPublished ? 'outfits.save.savedDraft' : 'outfits.save.saved')
              : t('outfits.save.none')
  const blocked = s === 'conflict' || s === 'deleted' || s === 'rejected'
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" data-testid="save-status" data-status={s} className="text-xs text-muted">
          {line}
        </p>
        {state.revision > 0 && !blocked ? (
          <Button variant="secondary" disabled={busy} onClick={run(onDiscard)}>
            {t(hasPublished ? 'outfits.save.discardDraft' : 'outfits.save.discardOutfit')}
          </Button>
        ) : null}
      </div>
      {blocked ? (
        <div role="alert" className="flex flex-col gap-2 rounded-card border border-danger p-3 text-sm">
          <p>
            {s === 'conflict'
              ? t('outfits.save.conflict')
              : s === 'deleted'
                ? t('outfits.save.deleted')
                : t(`outfits.save.rejected.${state.code}`, {
                    defaultValue: t('outfits.save.rejected.other'),
                  })}
          </p>
          <div className="flex flex-wrap gap-2">
            {s === 'conflict' ? (
              <Button variant="secondary" disabled={busy} onClick={run(onReload)}>
                {t('outfits.save.reload')}
              </Button>
            ) : null}
            <Button variant="primary" disabled={busy} onClick={run(onCopy)}>
              {t('outfits.save.copy')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
