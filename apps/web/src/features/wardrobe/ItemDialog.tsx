import { Button, Dialog } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { displayName, type Category } from '../categories'
import type { DictionaryEntry } from '../dictionaries'
import { LinkedOutfits } from '../outfits/LinkedOutfits'
import { PurgeDialog } from './PurgeDialog'
import { useImageUrl, type Item } from './use-items'

/** Read-only detail. Editing is a separate screen so a half-typed edit can never be lost to a Back gesture. */
export function ItemDialog({
  userId,
  open,
  onClose,
  onCloseAutoFocus,
  item,
  loading,
  categories,
  tags,
  locations,
  colors,
  busy,
  onFavorite,
  onArchive,
}: {
  userId: string
  open: boolean
  onClose: () => void
  onCloseAutoFocus: (e: Event) => void
  item: Item | null | undefined
  loading: boolean
  categories: Category[]
  tags: DictionaryEntry[]
  locations: DictionaryEntry[]
  colors: DictionaryEntry[]
  busy: boolean
  onFavorite: (item: Item) => void
  onArchive: (item: Item) => void
}) {
  const { t } = useTranslation()
  const [purging, setPurging] = useState(false)
  const url = useImageUrl(item?.mainKey)
  const cat = item ? categories.find((c) => c.id === item.categoryId) : undefined
  const child = cat?.children.find((c) => c.id === item?.subcategoryId)
  const name = item ? (item.name ?? t('clothes.unnamed')) : t('clothes.details')
  const rows: [string, string | undefined][] = item
    ? [
        [
          t('clothes.fields.category'),
          [cat && displayName(t, cat), child && displayName(t, child)].filter(Boolean).join(' › '),
        ],
        [t('clothes.fields.seasons'), item.seasons.map((s) => t(`clothes.season.${s}`)).join(', ')],
        [
          t('clothes.fields.tags'),
          item.tagIds
            .map((id) => tags.find((x) => x.id === id)?.label)
            .filter(Boolean)
            .join(', '),
        ],
        [
          t('clothes.fields.colors'),
          [
            ...item.palette.map((p) => t(`clothes.palette.${p}`)),
            ...item.colorIds.map((id) => colors.find((x) => x.id === id)?.label),
          ]
            .filter(Boolean)
            .join(', '),
        ],
        [t('clothes.fields.size'), item.size ?? undefined],
        [t('clothes.fields.brand'), item.brand ?? undefined],
        [t('clothes.fields.location'), locations.find((x) => x.id === item.locationId)?.label],
        [t('clothes.fields.notes'), item.notes ?? undefined],
      ]
    : []
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={name}
      closeLabel={t('common.close')}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {loading ? (
        <p role="status" className="mt-3 text-muted">
          {t('clothes.loading')}
        </p>
      ) : !item ? (
        <p className="mt-3 text-muted">{t('clothes.notFound')}</p>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          <div className="aspect-[4/5] w-full max-w-sm self-center overflow-hidden rounded-card bg-line">
            {url ? <img src={url} alt={name} className="size-full object-contain" /> : null}
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd>{v || t('clothes.fields.unspecified')}</dd>
              </div>
            ))}
          </dl>
          <LinkedOutfits userId={userId} itemId={item.id} />
          <div className="flex flex-wrap gap-2">
            <Link
              to="/clothes/$itemId/edit"
              params={{ itemId: item.id }}
              className="inline-flex min-h-11 items-center rounded-card bg-fg px-4 text-sm text-bg"
            >
              {t('clothes.edit')}
            </Link>
            <Button disabled={busy} onClick={() => onFavorite(item)}>
              {item.favorite ? t('clothes.unfavorite') : t('clothes.favorite')}
            </Button>
            <Button disabled={busy} onClick={() => onArchive(item)}>
              {item.archivedAt ? t('clothes.restore') : t('clothes.archive')}
            </Button>
            {item.archivedAt ? (
              <Button disabled={busy} onClick={() => setPurging(true)}>
                {t('clothes.purge.open')}
              </Button>
            ) : null}
          </div>
          {item.archivedAt ? (
            <PurgeDialog
              userId={userId}
              itemId={item.id}
              name={name}
              open={purging}
              onClose={() => setPurging(false)}
              onDone={() => {
                setPurging(false)
                onClose()
              }}
            />
          ) : null}
        </div>
      )}
    </Dialog>
  )
}
