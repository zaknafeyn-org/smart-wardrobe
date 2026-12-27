import { Button } from '@smart-wardrobe/ui'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { EmptyState } from '../../shared/EmptyState'
import { toggleIn } from '../wardrobe/filters'
import { OutfitPreview } from './OutfitPreview'
import { Picker } from './Picker'
import { useRefreshPreviews } from './refresh-previews'
import { useDuplicate, useGarmentNames, useOutfits, type OutfitCard, type OutfitView } from './use-outfits'

type Notice = { kind: 'copied'; id: string; omitted: number } | { kind: 'none' } | { kind: 'failed' }

function Card({
  c,
  view,
  busy,
  onDuplicate,
}: {
  c: OutfitCard
  view: OutfitView
  busy: boolean
  onDuplicate: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-1 rounded-card border border-line p-3 text-sm">
      <Link to="/outfits/$id/edit" params={{ id: c.id }} className="flex min-h-11 flex-col gap-1">
        <OutfitPreview card={c} />
        <span className="truncate font-medium">{c.title ?? t('outfits.untitled')}</span>
        <span className="text-xs text-muted">
          {t('outfits.layersShort', { count: c.layerCount })}
          {view === 'published' && c.hasDraft ? ` · ${t('outfits.hasDraft')}` : ''}
          {view === 'drafts' ? ` · ${t('outfits.draft')}` : ''}
        </span>
        {c.previewStale ? <span className="text-xs text-danger">{t('outfits.previewStale')}</span> : null}
      </Link>
      <Button
        disabled={busy}
        onClick={onDuplicate}
        aria-label={t('outfits.duplicateOf', { name: c.title ?? t('outfits.untitled') })}
      >
        {t('outfits.duplicate')}
      </Button>
    </div>
  )
}

export function OutfitsScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const navigate = useNavigate({ from: '/outfits' })
  const { garments = [] } = useSearch({ from: '/outfits' })
  const [view, setView] = useState<OutfitView>('published')
  const [picking, setPicking] = useState(false)
  const [match, setMatch] = useState<'any' | 'all'>('any')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const q = useOutfits(auth.userId, view, garments, match)
  const names = useGarmentNames(auth.userId, garments)
  const duplicate = useDuplicate(auth.userId)
  const cards = q.data?.pages.flatMap((p) => p.items) ?? []
  const refresh = useRefreshPreviews(auth.userId, cards, view === 'published')
  const setGarments = (next: string[]) =>
    void navigate({ search: { garments: next.length ? next : undefined }, replace: true })
  const nameOf = (id: string) => names.data?.find((g) => g.id === id)?.name ?? t('outfits.editor.unnamed')

  const copy = async (c: OutfitCard) => {
    setBusy(true)
    setNotice(null)
    try {
      const r = await duplicate(c.id)
      setNotice({ kind: 'copied', ...r })
    } catch (e) {
      setNotice({ kind: (e as { code?: string }).code === 'no_active_garments' ? 'none' : 'failed' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="outfits-h" className="p-4">
      <h1 id="outfits-h" className="font-display text-2xl">
        {t('outfits.title')}
      </h1>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link
          to="/outfits/new"
          className="inline-flex min-h-11 items-center rounded-card border border-line px-4 text-sm"
        >
          {t('outfits.new')}
        </Link>
        <div role="group" aria-label={t('outfits.view')} className="flex gap-1">
          {(['published', 'drafts'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`min-h-11 rounded-card border px-3 text-sm ${view === v ? 'border-fg bg-line' : 'border-line'}`}
            >
              {t(`outfits.views.${v}`)}
            </button>
          ))}
        </div>
        <Button onClick={() => setPicking(true)} disabled={garments.length >= 10}>
          {t('outfits.filterByGarment')}
        </Button>
      </div>
      {garments.length ? (
        <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="garment-filter">
          <ul className="flex flex-wrap gap-2" aria-label={t('outfits.activeFilters')}>
            {garments.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => setGarments(garments.filter((g) => g !== id))}
                  aria-label={t('outfits.removeFilter', { name: nameOf(id) })}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-3 text-sm"
                >
                  {nameOf(id)} <span aria-hidden>×</span>
                </button>
              </li>
            ))}
          </ul>
          {garments.length > 1 ? (
            <label className="inline-flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={match === 'all'}
                onChange={(e) => setMatch(e.target.checked ? 'all' : 'any')}
              />
              {t('outfits.matchAll')}
            </label>
          ) : null}
        </div>
      ) : null}
      {refresh.working || refresh.pending > 0 ? (
        <p role="status" data-testid="refresh-status" className="mt-3 text-sm text-muted">
          {refresh.failed > 0 ? (
            <>
              {t('outfits.refresh.failed', { count: refresh.failed })}{' '}
              <button type="button" className="underline" onClick={refresh.retry}>
                {t('outfits.refresh.retry')}
              </button>
            </>
          ) : (
            t('outfits.refresh.working', { count: refresh.pending })
          )}
        </p>
      ) : null}
      {notice ? (
        <p role="status" data-testid="outfit-notice" className="mt-3 text-sm">
          {notice.kind === 'copied' ? (
            <>
              {t(notice.omitted ? 'outfits.copiedOmitted' : 'outfits.copied', { count: notice.omitted })}{' '}
              <Link to="/outfits/$id/edit" params={{ id: notice.id }} className="underline">
                {t('outfits.openCopy')}
              </Link>
            </>
          ) : (
            t(notice.kind === 'none' ? 'outfits.copyNone' : 'outfits.copyFailed')
          )}
        </p>
      ) : null}
      {q.isError ? (
        <p role="alert" className="mt-4">
          {t('outfits.loadFailed')}
        </p>
      ) : !q.isPending && cards.length === 0 ? (
        <EmptyState
          title={t(
            garments.length
              ? 'outfits.emptyFiltered.title'
              : view === 'drafts'
                ? 'outfits.emptyDrafts.title'
                : 'outfits.empty.title',
          )}
          body={t(
            garments.length
              ? 'outfits.emptyFiltered.body'
              : view === 'drafts'
                ? 'outfits.emptyDrafts.body'
                : 'outfits.empty.body',
          )}
        />
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="outfit-grid">
          {cards.map((c) => (
            <li key={c.id}>
              <Card c={c} view={view} busy={busy} onDuplicate={() => void copy(c)} />
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage ? (
        <button
          type="button"
          disabled={q.isFetchingNextPage}
          onClick={() => void q.fetchNextPage()}
          className="mt-4 min-h-11 rounded-card border border-line px-4 text-sm"
        >
          {t('outfits.loadMore')}
        </button>
      ) : null}
      {picking ? (
        <Picker
          open
          onClose={() => setPicking(false)}
          userId={auth.userId}
          placed={new Set(garments)}
          count={0}
          onPick={(item) => setGarments(toggleIn(garments, item.id))}
          notice=""
        />
      ) : null}
    </section>
  )
}
