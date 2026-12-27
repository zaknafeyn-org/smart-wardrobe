import { MAX_LAYERS } from '@smart-wardrobe/domain'
import { Button, Dialog } from '@smart-wardrobe/ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useImageUrl, type Item } from '../wardrobe/use-items'
import { usePicker } from './use-picker'

/** Active garments only. Tapping a placed garment selects its layer; at the layer limit nothing can be added. */
export function Picker({
  open,
  onClose,
  userId,
  placed,
  count,
  onPick,
  notice,
}: {
  open: boolean
  onClose: () => void
  userId: string
  placed: ReadonlySet<string>
  count: number
  onPick: (item: Item) => void
  notice: string
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const p = usePicker(userId, search, open)
  const full = count >= MAX_LAYERS
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={t('outfits.editor.pickerTitle')}
      closeLabel={t('outfits.editor.close')}
    >
      <div className="mt-3 flex flex-col gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={t('outfits.editor.search')}
          placeholder={t('outfits.editor.search')}
          className="min-h-11 rounded-card border border-line bg-surface px-3 text-sm"
        />
        <p role="status" className="min-h-5 text-sm text-muted">
          {full ? t('outfits.editor.full', { max: MAX_LAYERS }) : notice}
        </p>
        {p.items.length === 0 && !p.loading ? (
          <p className="text-sm text-muted">{t('outfits.editor.emptyPicker')}</p>
        ) : null}
        <ul className="grid grid-cols-3 gap-2" data-testid="picker-grid">
          {p.items.map((item) => (
            <li key={item.id}>
              <PickCard
                item={item}
                placed={placed.has(item.id)}
                disabled={full && !placed.has(item.id)}
                onPick={() => onPick(item)}
              />
            </li>
          ))}
        </ul>
        {p.hasMore ? (
          <Button onClick={p.more} disabled={p.fetching}>
            {t('outfits.editor.loadMore')}
          </Button>
        ) : null}
      </div>
    </Dialog>
  )
}

function PickCard({
  item,
  placed,
  disabled,
  onPick,
}: {
  item: Item
  placed: boolean
  disabled: boolean
  onPick: () => void
}) {
  const { t } = useTranslation()
  const url = useImageUrl(item.thumbKey)
  const name = item.name ?? t('outfits.editor.unnamed')
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled}
      aria-label={placed ? `${name} (${t('outfits.editor.placed')})` : name}
      className="relative flex min-h-11 w-full flex-col gap-1 rounded-card border border-line p-1 text-left text-xs disabled:opacity-50"
    >
      <span className="block aspect-[4/5] w-full overflow-hidden rounded-card bg-line">
        {url ? <img src={url} alt="" className="size-full object-contain" /> : null}
      </span>
      <span className="truncate">{name}</span>
      {placed ? (
        <span className="absolute right-1 top-1 rounded-card bg-fg px-1 text-bg">
          {t('outfits.editor.placed')}
        </span>
      ) : null}
    </button>
  )
}
