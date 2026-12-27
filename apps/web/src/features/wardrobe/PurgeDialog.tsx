import { Button, Dialog } from '@smart-wardrobe/ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDeletionImpact, usePurge, type OutfitImpact } from './use-purge'

type Failure = 'changed' | 'failed' | null

const title = (o: OutfitImpact, fallback: string) => o.published?.title ?? o.draft?.title ?? fallback

/**
 * Permanent removal of an archived garment. It lists what will happen to every outfit that uses it, in plain words,
 * and removes nothing until the member ticks the box and confirms. If anything changed since the list was read, the
 * server refuses, the list is read again and the member has to confirm again.
 */
export function PurgeDialog({
  userId,
  itemId,
  name,
  open,
  onClose,
  onDone,
}: {
  userId: string
  itemId: string
  name: string
  open: boolean
  onClose: () => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const impact = useDeletionImpact(userId, itemId, open)
  const purge = usePurge(userId)
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure>(null)
  const untitled = t('outfits.untitled')

  const confirm = async () => {
    if (!impact.data) return
    setBusy(true)
    setFailure(null)
    try {
      await purge(itemId, impact.data)
      onDone()
    } catch (e) {
      setSure(false)
      if ((e as { code?: string }).code === 'impact_changed') {
        setFailure('changed')
        await impact.refetch()
      } else setFailure('failed')
    } finally {
      setBusy(false)
    }
  }

  const groups: { outcome: OutfitImpact['outcome']; key: string }[] = [
    { outcome: 'delete_outfit', key: 'deleted' },
    { outcome: 'remove_publication', key: 'publication' },
    { outcome: 'discard_draft', key: 'draft' },
    { outcome: 'remove_layers', key: 'layers' },
  ]
  const outfits = impact.data?.outfits ?? []

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && !busy && onClose()}
      title={t('clothes.purge.title', { name })}
      closeLabel={t('common.close')}
    >
      <div className="mt-3 flex flex-col gap-3 text-sm" data-testid="purge-dialog">
        {impact.isPending ? (
          <p role="status" className="text-muted">
            {t('clothes.purge.loading')}
          </p>
        ) : impact.isError ? (
          <p role="alert">{t('clothes.purge.loadFailed')}</p>
        ) : (
          <>
            <p>{t('clothes.purge.intro')}</p>
            {outfits.length === 0 ? <p>{t('clothes.purge.noOutfits')}</p> : null}
            {groups.map(({ outcome, key }) => {
              const list = outfits.filter((o) => o.outcome === outcome)
              if (!list.length) return null
              return (
                <section key={key} aria-label={t(`clothes.purge.${key}`)}>
                  <h3 className="font-medium">{t(`clothes.purge.${key}`)}</h3>
                  <ul className="ml-4 list-disc">
                    {list.map((o) => (
                      <li key={o.id}>
                        {title(o, untitled)}
                        {outcome === 'remove_publication' && o.draft
                          ? ` — ${t('clothes.purge.draftKept', { count: o.draft.remaining })}`
                          : ''}
                        {outcome === 'remove_layers'
                          ? ` — ${t('clothes.purge.remaining', { count: (o.published ?? o.draft)?.remaining ?? 0 })}`
                          : ''}
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })}
            <p className="text-muted" data-testid="purge-links">
              {impact.data.links.length
                ? t('clothes.purge.links', { count: impact.data.links.reduce((n, l) => n + l.count, 0) })
                : t('clothes.purge.linksNone')}
            </p>
            {failure === 'changed' ? (
              <p role="alert" data-testid="purge-changed">
                {t('clothes.purge.changed')}
              </p>
            ) : null}
            {failure === 'failed' ? <p role="alert">{t('clothes.purge.failed')}</p> : null}
            <label className="inline-flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
              {t('clothes.purge.confirm')}
            </label>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={onClose} disabled={busy}>
                {t('clothes.purge.cancel')}
              </Button>
              <Button
                variant="primary"
                className="flex-1"
                disabled={!sure || busy}
                onClick={() => void confirm()}
              >
                {t('clothes.purge.action')}
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}
