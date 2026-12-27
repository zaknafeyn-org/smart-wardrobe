import { useTranslation } from 'react-i18next'
import { EmptyState } from '../shared/EmptyState'

/** Collections stay empty by design: no controls, nothing to manage. */
export function CollectionsScreen() {
  const { t } = useTranslation()
  return (
    <section aria-labelledby="collections-h" className="p-4">
      <h1 id="collections-h" className="font-display text-2xl">
        {t('collections.title')}
      </h1>
      <EmptyState title={t('collections.empty.title')} body={t('collections.empty.body')} />
    </section>
  )
}
