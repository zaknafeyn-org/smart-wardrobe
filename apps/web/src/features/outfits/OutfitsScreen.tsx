import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../shared/EmptyState'

export function OutfitsScreen() {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="outfits-h" className="p-4">
      <h1 id="outfits-h" className="font-display text-2xl">
        {t('outfits.title')}
      </h1>
      <Link
        to="/outfits/new"
        className="mt-3 inline-flex min-h-11 items-center rounded-card border border-line px-4 text-sm"
      >
        {t('outfits.new')}
      </Link>
      <EmptyState title={t('outfits.empty.title')} body={t('outfits.empty.body')} />
    </section>
  )
}
