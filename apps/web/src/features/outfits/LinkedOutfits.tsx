import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { OutfitPreview } from './OutfitPreview'
import { useLinkedOutfits, type OutfitCard } from './use-outfits'

const SHOWN = 6

function Strip({ cards, label }: { cards: OutfitCard[]; label: string }) {
  const { t } = useTranslation()
  return (
    <ul className="grid grid-cols-3 gap-2" aria-label={label}>
      {cards.slice(0, SHOWN).map((c) => (
        <li key={c.id}>
          <Link to="/outfits/$id/edit" params={{ id: c.id }} aria-label={c.title ?? t('outfits.untitled')}>
            <OutfitPreview card={c} />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/**
 * Outfits that use a garment. The main strip is published versions only, so an unfinished draft never makes a garment look
 * used; drafts that reference it are listed apart, as private work.
 */
export function LinkedOutfits({ userId, itemId }: { userId: string; itemId: string }) {
  const { t } = useTranslation()
  const pub = useLinkedOutfits(userId, itemId, 'published', SHOWN + 1)
  const drafts = useLinkedOutfits(userId, itemId, 'drafts', SHOWN + 1)
  if (pub.isPending || pub.isError) return null
  const n = pub.data.items.length
  return (
    <section aria-labelledby="linked-h" className="flex flex-col gap-2" data-testid="linked-outfits">
      <h3 id="linked-h" className="text-sm font-medium">
        {t('outfits.linked.title')}
      </h3>
      {n === 0 ? (
        <p className="text-sm text-muted">{t('outfits.linked.none')}</p>
      ) : (
        <>
          <p className="text-sm text-muted" data-testid="linked-count">
            {n > SHOWN
              ? t('outfits.linked.countMore', { count: SHOWN })
              : t('outfits.linked.count', { count: n })}
          </p>
          <Strip cards={pub.data.items} label={t('outfits.linked.title')} />
          <Link
            to="/outfits"
            search={{ garments: [itemId] }}
            className="inline-flex min-h-11 items-center text-sm underline"
          >
            {t('outfits.linked.viewAll')}
          </Link>
        </>
      )}
      {drafts.data && drafts.data.items.length > 0 ? (
        <div data-testid="linked-drafts" className="flex flex-col gap-2">
          <h4 className="text-sm text-muted">{t('outfits.linked.drafts')}</h4>
          <Strip cards={drafts.data.items} label={t('outfits.linked.drafts')} />
        </div>
      ) : null}
    </section>
  )
}
