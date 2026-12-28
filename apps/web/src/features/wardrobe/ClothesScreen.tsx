import { Button } from '@smart-wardrobe/ui'
import { getRouteApi, Link, useRouterState } from '@tanstack/react-router'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../shared/EmptyState'
import type { ActiveAuth } from '../auth'
import { useTaxonomy } from '../categories'
import { useDictionary } from '../dictionaries'
import { BulkBar } from './BulkBar'
import { FilterSheet } from './FilterSheet'
import { activeFilterCount, hasAnyFilter } from './filters'
import { ItemCard } from './ItemCard'
import { ItemDialog } from './ItemDialog'
import { keepLoaded, toggle } from './selection'
import { useWardrobeSession, wardrobeSession } from './session-store'
import { useGridColumns } from './use-grid-columns'
import { isUuid, useItem, useItemActions, useItems, type BulkOp, type Item, type ItemSort } from './use-items'

const route = getRouteApi('/clothes')
const SORTS: ItemSort[] = ['created_desc', 'updated_desc', 'name_asc', 'name_desc', 'used_desc', 'used_asc']
const control = 'min-h-11 rounded-card border border-line bg-surface px-3 text-sm'

export function ClothesScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const userId = auth.userId
  const { item } = route.useSearch()
  const navigate = route.useNavigate()
  const pushed = useRouterState({
    select: (s) => (s.location.state as { modalPush?: boolean }).modalPush === true,
  })
  const settings = auth.account.settings
  const columns = useGridColumns(settings ?? { columns_phone: 2, columns_tablet: 5, columns_desktop: 6 })
  const { filters, sort, selecting, selection } = useWardrobeSession()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const lastOpener = useRef<string | null>(null)

  const taxonomy = useTaxonomy(userId).data ?? []
  const tags = useDictionary(userId, 'tags').data ?? []
  const locations = useDictionary(userId, 'locations').data ?? []
  const colors = useDictionary(userId, 'colors').data ?? []
  const pageSize = settings?.batch_size ?? 25
  const list = useItems(userId, filters, sort, pageSize)
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data])
  const actions = useItemActions(userId)
  const detail = useItem(userId, item ?? '')

  // The search box is local while typing and joins the filters after a pause, so each keystroke is not a request.
  const [text, setText] = useState(filters.search)
  const [seenSearch, setSeenSearch] = useState(filters.search)
  if (seenSearch !== filters.search) {
    // An external change (reset, sign-out) replaces what is typed; adjusted during render rather than in an effect.
    setSeenSearch(filters.search)
    setText(filters.search)
  }
  useEffect(() => {
    if (text === filters.search) return
    const id = setTimeout(
      () => wardrobeSession.setFilters({ ...wardrobeSession.get().filters, search: text }),
      300,
    )
    return () => clearTimeout(id)
  }, [text, filters.search])

  const toggleSelecting = () => {
    // Search text still inside the pause is applied now: arriving later it would end the selection just started.
    if (!selecting && text !== filters.search) wardrobeSession.setFilters({ ...filters, search: text })
    wardrobeSession.setSelecting(!selecting)
  }

  // Selection only ever names items that are on screen.
  const ids = useMemo(() => items.map((i) => i.id), [items])
  useEffect(() => {
    if (list.data && selection.size)
      wardrobeSession.setSelection(keepLoaded(wardrobeSession.get().selection, ids))
  }, [ids, list.data, selection.size])

  // Scroll: remembered while mounted, restored once the remembered batches are on screen.
  useLayoutEffect(() => {
    const on = () => wardrobeSession.rememberScroll(window.scrollY)
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on) // removed before the DOM goes, so the browser's clamp to 0 is never recorded
  }, [])
  const restored = useRef(false)
  useLayoutEffect(() => {
    if (restored.current || !list.data) return
    restored.current = true
    const y = wardrobeSession.get().scrollY
    if (y > 0) window.scrollTo(0, y)
  }, [list.data])

  const open = (id: string) => {
    lastOpener.current = id
    void navigate({ search: { item: id }, state: { modalPush: true } as never })
  }
  // A dialog opened by our own push closes by going Back, so history stays truthful; a deep link just drops the param.
  const close = () => (pushed ? window.history.back() : void navigate({ search: {}, replace: true }))

  const run = async (f: () => Promise<unknown>, okCount?: number) => {
    setBusy(true)
    setMessage(null)
    try {
      await f()
      if (okCount !== undefined) setMessage({ kind: 'ok', text: t('clothes.bulk.done', { count: okCount }) })
      return true
    } catch (e) {
      setMessage({
        kind: 'error',
        text:
          (e as { code?: string }).code === 'not_found'
            ? t('clothes.bulk.errNotFound')
            : t('clothes.bulk.errGeneric'),
      })
      return false
    } finally {
      setBusy(false)
    }
  }
  const bulk = async (op: BulkOp) => {
    const chosen = [...selection]
    if (await run(() => actions.bulk(chosen, op), chosen.length)) wardrobeSession.setSelection(new Set())
  }
  const quick = (i: Item, op: BulkOp) => void run(() => actions.bulk([i.id], op))

  const filtered = hasAnyFilter(filters)
  const nFilters = activeFilterCount(filters)
  const empty = list.isSuccess && items.length === 0

  return (
    <section aria-labelledby="clothes-h" className={`p-4 ${selecting ? 'pb-40' : 'pb-24'}`}>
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

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label={t('clothes.searchLabel')}
          placeholder={t('clothes.searchPlaceholder')}
          className={`${control} min-w-0 flex-1 basis-48`}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button onClick={() => setFiltersOpen(true)}>
          {nFilters ? t('clothes.filtersCount', { count: nFilters }) : t('clothes.filters')}
        </Button>
        <select
          aria-label={t('clothes.sortLabel')}
          className={control}
          value={sort}
          onChange={(e) => wardrobeSession.setSort(e.target.value as ItemSort)}
        >
          {SORTS.map((s) => (
            <option key={s} value={s}>
              {t(`clothes.sort.${s}`)}
            </option>
          ))}
        </select>
        <select
          aria-label={t('clothes.view.label')}
          className={control}
          value={filters.archived ? 'archive' : 'active'}
          onChange={(e) => wardrobeSession.setFilters({ ...filters, archived: e.target.value === 'archive' })}
        >
          <option value="active">{t('clothes.view.active')}</option>
          <option value="archive">{t('clothes.view.archive')}</option>
        </select>
        <Button
          variant={selecting ? 'primary' : 'secondary'}
          aria-pressed={selecting}
          onClick={toggleSelecting}
        >
          {selecting ? t('clothes.selectDone') : t('clothes.select')}
        </Button>
      </div>

      {message ? (
        <p
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`mt-2 text-sm ${message.kind === 'error' ? 'text-danger' : 'text-muted'}`}
        >
          {message.text}
        </p>
      ) : null}

      {list.isPending ? (
        <p role="status" className="mt-4 text-muted">
          {t('clothes.loading')}
        </p>
      ) : list.isError ? (
        <div role="alert" className="mt-4 flex items-center gap-3">
          <span>{t('clothes.loadError')}</span>
          <Button onClick={() => void list.refetch()}>{t('common.retry')}</Button>
        </div>
      ) : empty ? (
        filtered ? (
          <EmptyState title={t('clothes.emptyFiltered.title')} body={t('clothes.emptyFiltered.body')} />
        ) : filters.archived ? (
          <EmptyState title={t('clothes.emptyArchive.title')} body={t('clothes.emptyArchive.body')} />
        ) : (
          <EmptyState title={t('clothes.empty.title')} body={t('clothes.empty.body')} />
        )
      ) : (
        <>
          <p className="my-3 text-sm text-muted" data-testid="count">
            {t('clothes.count', { count: items.length })}
          </p>
          <ul
            className="grid gap-3"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            data-testid="grid"
          >
            {items.map((it) => (
              <ItemCard
                key={it.id}
                item={it}
                categories={taxonomy}
                cardMode={settings?.card_mode}
                borders={settings?.borders !== false}
                selecting={selecting}
                selected={selection.has(it.id)}
                onOpen={() => open(it.id)}
                onToggle={() => wardrobeSession.setSelection(toggle(selection, it.id))}
              />
            ))}
          </ul>
          {list.hasNextPage ? (
            <div className="mt-4 flex justify-center">
              <Button
                data-testid="load-more"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {list.isFetchingNextPage ? t('clothes.loading') : t('clothes.loadMore')}
              </Button>
            </div>
          ) : null}
        </>
      )}

      {selecting ? (
        <BulkBar
          count={selection.size}
          archived={filters.archived}
          categories={taxonomy}
          tags={tags}
          busy={busy}
          onRun={(op) => void bulk(op)}
          onClear={() => wardrobeSession.setSelecting(false)}
        />
      ) : null}
      <FilterSheet
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        filters={filters}
        onChange={(f) => wardrobeSession.setFilters(f)}
        categories={taxonomy}
        tags={tags}
        locations={locations}
        colors={colors}
      />
      <ItemDialog
        userId={auth.userId}
        open={!!item}
        onClose={close}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          document.querySelector<HTMLElement>(`[data-card-id="${lastOpener.current ?? item}"]`)?.focus()
        }}
        item={detail.data}
        loading={!!item && isUuid(item) && detail.isPending}
        categories={taxonomy}
        tags={tags}
        locations={locations}
        colors={colors}
        busy={busy}
        onFavorite={(i) => quick(i, { favorite: !i.favorite })}
        onArchive={(i) => quick(i, { archived: !i.archivedAt })}
      />
    </section>
  )
}
