import { Button } from '@smart-wardrobe/ui'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useBackendDown } from '../shared/backend-status'
import { reloadForUpdate, useOnline, useUpdateReady } from '../shared/pwa'

/** Two quiet notices above everything: no connection (private data and saves need one) and a new version waiting. */
export function ConnectionNotices() {
  const { t } = useTranslation()
  const online = useOnline()
  const update = useUpdateReady()
  const qc = useQueryClient()
  const unavailable = useBackendDown() && online // offline has its own notice
  if (online && !update && !unavailable) return null
  return (
    <div
      className="fixed inset-x-0 top-0 z-50 flex flex-col gap-1 p-2 pt-[calc(0.5rem+env(safe-area-inset-top))]"
      data-testid="notices"
    >
      {!online ? (
        <p
          role="status"
          className="rounded-card border border-line bg-surface p-2 text-sm shadow"
          data-testid="offline-notice"
        >
          {t('pwa.offline')}
        </p>
      ) : null}
      {unavailable ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-card border border-line bg-surface p-2 text-sm shadow"
          data-testid="unavailable-notice"
        >
          <span className="flex-1">{t('pwa.unavailable')}</span>
          <Button onClick={() => void qc.refetchQueries({ type: 'active' })}>{t('pwa.retry')}</Button>
        </div>
      ) : null}
      {update ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-card border border-line bg-surface p-2 text-sm shadow"
          data-testid="update-notice"
        >
          <span className="flex-1">{t('pwa.updateReady')}</span>
          <Button onClick={reloadForUpdate}>{t('pwa.reload')}</Button>
        </div>
      ) : null}
    </div>
  )
}
