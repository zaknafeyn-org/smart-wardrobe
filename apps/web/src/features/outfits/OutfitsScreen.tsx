import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { EmptyState } from '../../shared/EmptyState'
import { useImageUrl } from '../wardrobe/use-items'
import { useOutfits, type OutfitCard, type OutfitView } from './use-outfits'

function Card({ c, view }: { c: OutfitCard; view: OutfitView }) {
  const { t } = useTranslation()
  const url = useImageUrl(c.previewThumbKey)
  const aspect = c.ratio === '1:1' ? '1 / 1' : c.ratio === '5:4' ? '5 / 4' : '4 / 5'
  return (
    <Link
      to="/outfits/$id/edit"
      params={{ id: c.id }}
      className="flex min-h-11 flex-col gap-1 rounded-card border border-line p-3 text-sm"
    >
      <span
        className="flex items-center justify-center overflow-hidden rounded bg-line"
        style={{ aspectRatio: aspect }}
      >
        {url ? <img src={url} alt="" className="h-full w-full object-contain" /> : null}
      </span>
      <span className="truncate font-medium">{c.title ?? t('outfits.untitled')}</span>
      <span className="text-xs text-muted">
        {t('outfits.layersShort', { count: c.layerCount })}
        {view === 'published' && c.hasDraft ? ` · ${t('outfits.hasDraft')}` : ''}
        {view === 'drafts' ? ` · ${t('outfits.draft')}` : ''}
      </span>
      {c.previewStale ? <span className="text-xs text-danger">{t('outfits.previewStale')}</span> : null}
    </Link>
  )
}

export function OutfitsScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const [view, setView] = useState<OutfitView>('published')
  const q = useOutfits(auth.userId, view)
  const cards = q.data?.pages.flatMap((p) => p.items) ?? []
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
      </div>
      {q.isError ? (
        <p role="alert" className="mt-4">
          {t('outfits.loadFailed')}
        </p>
      ) : !q.isPending && cards.length === 0 ? (
        <EmptyState
          title={t(view === 'drafts' ? 'outfits.emptyDrafts.title' : 'outfits.empty.title')}
          body={t(view === 'drafts' ? 'outfits.emptyDrafts.body' : 'outfits.empty.body')}
        />
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="outfit-grid">
          {cards.map((c) => (
            <li key={c.id}>
              <Card c={c} view={view} />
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
    </section>
  )
}
