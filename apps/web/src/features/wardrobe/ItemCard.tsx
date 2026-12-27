import { Heart } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { displayName, type Category } from '../categories'
import { useImageUrl, type Item } from './use-items'

export function ItemCard({
  item,
  categories,
  cardMode,
  borders,
  selecting,
  selected,
  onOpen,
  onToggle,
}: {
  item: Item
  categories: Category[]
  cardMode: string | undefined
  borders: boolean
  selecting: boolean
  selected: boolean
  onOpen: () => void
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const url = useImageUrl(item.thumbKey)
  const name = item.name ?? t('clothes.unnamed')
  const cat = categories.find((c) => c.id === item.categoryId)
  const catName = cardMode === 'image_name_category' && cat ? displayName(t, cat) : ''
  // The accessible name carries everything the card shows, so a voice-control user can say what they read.
  const label = [selecting ? t('clothes.selectItem', { name }) : t('clothes.open', { name }), catName]
    .filter(Boolean)
    .join(' ')
  return (
    <li className="relative">
      <button
        type="button"
        data-card-id={item.id}
        aria-label={label}
        aria-pressed={selecting ? selected : undefined}
        onClick={selecting ? onToggle : onOpen}
        className={`block w-full overflow-hidden rounded-card text-left ${borders ? 'border border-line' : ''} ${selected ? 'outline outline-2 outline-focus' : ''}`}
      >
        <div className="aspect-[4/5] w-full bg-line">
          {url ? <img src={url} alt="" className="size-full object-cover" draggable={false} /> : null}
        </div>
        {cardMode !== 'image' ? (
          <div className="p-2 text-sm">
            <div className="truncate">{name}</div>{' '}
            {cardMode === 'image_name_category' && cat ? (
              <div className="truncate text-muted">{displayName(t, cat)}</div>
            ) : null}
          </div>
        ) : null}
      </button>
      {item.favorite ? (
        <Heart
          aria-hidden
          size={16}
          className="pointer-events-none absolute right-2 top-2 fill-current text-bg drop-shadow"
        />
      ) : null}
      {selecting ? (
        <span
          aria-hidden
          className={`pointer-events-none absolute left-2 top-2 flex size-6 items-center justify-center rounded-full border-2 border-bg text-xs ${selected ? 'bg-fg text-bg' : 'bg-black/30'}`}
        >
          {selected ? '✓' : ''}
        </span>
      ) : null}
    </li>
  )
}
