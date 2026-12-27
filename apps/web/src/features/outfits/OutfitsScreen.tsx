import { useTranslation } from 'react-i18next'
import { EmptyState } from '../../shared/EmptyState'

export function OutfitsScreen() {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="outfits-h" className="p-4">
      <h1 id="outfits-h" className="font-display text-2xl">
        {t('outfits.title')}
      </h1>
      <EmptyState title={t('outfits.empty.title')} body={t('outfits.empty.body')} />
    </section>
  )
}
