import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { usePublicShare } from './use-public-share'

const ASPECT = { '1:1': '1 / 1', '5:4': '5 / 4', '4:5': '4 / 5' } as const

/** Meta tags that keep a link page out of indexes and out of referrers, set before anything is fetched. */
function useGuardedHead() {
  useEffect(() => {
    const add = (name: string, content: string) => {
      const m = document.createElement('meta')
      m.name = name
      m.content = content
      document.head.appendChild(m)
      return m
    }
    const tags = [add('robots', 'noindex, nofollow, noarchive'), add('referrer', 'no-referrer')]
    const title = document.title
    document.title = 'Smart Wardrobe'
    return () => {
      tags.forEach((t) => t.remove())
      document.title = title
    }
  }, [])
}

/** The public view of a shared outfit. No sign-in, no app chrome, nothing but what the link enables. */
export function SharePage() {
  const { t } = useTranslation()
  useGuardedHead()
  const view = usePublicShare(typeof window === 'undefined' ? '' : window.location.hash)

  if (view.phase !== 'ready') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-2 p-6 text-center">
        <p role="status" data-testid="share-state" data-state={view.phase}>
          {t(`share.state.${view.phase}`)}
        </p>
      </main>
    )
  }
  const s = view.share
  const garments = s.garments ?? []
  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 p-4" data-testid="share-ready">
      {view.imageUrl ? (
        <img
          src={view.imageUrl}
          alt={s.name ?? t('share.imageAlt')}
          data-testid="share-image"
          className="w-full rounded-card bg-surface object-contain"
          style={{ aspectRatio: ASPECT[s.ratio] }}
        />
      ) : null}
      {s.name ? (
        <h1 className="font-display text-2xl" data-testid="share-name">
          {s.name}
        </h1>
      ) : null}
      {s.description ? <p data-testid="share-description">{s.description}</p> : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {s.mood ? (
          <>
            <dt className="text-muted">{t('share.mood')}</dt>
            <dd>{s.mood}</dd>
          </>
        ) : null}
        {s.occasion ? (
          <>
            <dt className="text-muted">{t('share.occasion')}</dt>
            <dd>{s.occasion}</dd>
          </>
        ) : null}
        {s.seasons?.length ? (
          <>
            <dt className="text-muted">{t('share.seasons')}</dt>
            <dd>{s.seasons.map((x) => t(`season.${x}`, { defaultValue: x })).join(', ')}</dd>
          </>
        ) : null}
        {s.tags?.length ? (
          <>
            <dt className="text-muted">{t('share.tags')}</dt>
            <dd>{s.tags.join(', ')}</dd>
          </>
        ) : null}
      </dl>
      {garments.length ? (
        <section aria-labelledby="share-garments">
          <h2 id="share-garments" className="text-sm font-medium">
            {t('share.garments')}
          </h2>
          <ul className="text-sm" data-testid="share-garments">
            {garments.map((g, i) => (
              <li key={i}>
                {[g.name, g.brand, g.size ? t('share.size', { size: g.size }) : null]
                  .filter(Boolean)
                  .join(' · ')}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {s.download && view.imageUrl ? (
        <a
          href={view.imageUrl}
          download="outfit.webp"
          data-testid="share-download"
          className="inline-flex min-h-11 items-center justify-center rounded-card border border-line px-4 text-sm"
        >
          {t('share.download')}
        </a>
      ) : null}
    </main>
  )
}
