import { Dialog } from '@smart-wardrobe/ui'
import { getRouteApi, Link, useRouterState } from '@tanstack/react-router'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../shared/EmptyState'
import type { ActiveAuth } from '../auth'
import { fixtureItems, shellFixturesEnabled } from './fixtures'
import { useGridColumns } from './use-grid-columns'

const route = getRouteApi('/clothes')

export function ClothesScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const { item } = route.useSearch()
  const navigate = route.useNavigate()
  const pushed = useRouterState({
    select: (s) => (s.location.state as { modalPush?: boolean }).modalPush === true,
  })
  const settings = auth.account.settings
  const columns = useGridColumns(settings ?? { columns_phone: 2, columns_tablet: 5, columns_desktop: 6 })
  const lastOpener = useRef<string | null>(null)
  const items = shellFixturesEnabled() ? fixtureItems() : []
  const current = items.find((i) => i.id === item)

  const open = (id: string) => {
    lastOpener.current = id
    void navigate({ search: { item: id }, state: { modalPush: true } as never })
  }
  // A dialog opened by our own push closes by going Back, so history stays truthful; a deep link just drops the param.
  const close = () => (pushed ? window.history.back() : void navigate({ search: {}, replace: true }))

  return (
    <section aria-labelledby="clothes-h" className="p-4 pb-24">
      <div className="flex items-center justify-between gap-2">
        <h1 id="clothes-h" className="font-display text-2xl">
          {t('clothes.title')}
        </h1>
        <Link
          to="/clothes/new"
          className="inline-flex min-h-11 items-center rounded-card border border-line px-4 text-sm"
        >
          {t('clothes.add')}
        </Link>
      </div>
      {items.length === 0 ? (
        <EmptyState title={t('clothes.empty.title')} body={t('clothes.empty.body')} />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">{t('clothes.count', { count: items.length })}</p>
          <ul
            className="grid gap-3"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            data-testid="grid"
          >
            {items.map((it) => {
              const name = t('clothes.fixtureName', { n: it.n })
              return (
                <li key={it.id}>
                  <button
                    type="button"
                    data-card-id={it.id}
                    aria-label={t('clothes.open', { name })}
                    onClick={() => open(it.id)}
                    className={`block w-full overflow-hidden rounded-card text-left ${settings?.borders === false ? '' : 'border border-line'}`}
                  >
                    <div className="aspect-[4/5] w-full" style={{ background: `hsl(${it.hue} 35% 70%)` }} />
                    {settings?.card_mode !== 'image' ? (
                      <div className="p-2 text-sm">
                        <div className="truncate">{name}</div>
                        {settings?.card_mode === 'image_name_category' ? (
                          <div className="truncate text-muted">{t('clothes.fixtureCategory')}</div>
                        ) : null}
                      </div>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <Dialog
        open={!!item}
        onOpenChange={(o) => !o && close()}
        title={current ? t('clothes.fixtureName', { n: current.n }) : t('clothes.details')}
        closeLabel={t('common.close')}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          document.querySelector<HTMLElement>(`[data-card-id="${lastOpener.current ?? item}"]`)?.focus()
        }}
      >
        <p className="mt-3 text-muted">{current ? t('clothes.detailsBody') : t('clothes.notFound')}</p>
      </Dialog>
    </section>
  )
}
