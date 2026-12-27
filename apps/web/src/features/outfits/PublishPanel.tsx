import { Button } from '@smart-wardrobe/ui'
import { useTranslation } from 'react-i18next'
import type { PublishState } from './use-publish'

export function PublishPanel({
  state,
  published,
  canPublish,
  onPublish,
}: {
  state: PublishState
  published: boolean
  canPublish: boolean
  onPublish: () => void
}) {
  const { t } = useTranslation()
  const working = state.step === 'working'
  return (
    <section aria-labelledby="pub-h" className="flex flex-col gap-2 rounded-card border border-line p-3">
      <h2 id="pub-h" className="text-sm font-medium">
        {t('outfits.publish.title')}
      </h2>
      <p className="text-xs text-muted">
        {t(published ? 'outfits.publish.hintPublished' : 'outfits.publish.hint')}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={working || !canPublish} onClick={onPublish}>
          {t(published ? 'outfits.publish.again' : 'outfits.publish.action')}
        </Button>
        <p role="status" data-testid="publish-status" data-step={state.step} className="text-sm">
          {state.step === 'working'
            ? t(`outfits.publish.phase.${state.phase}`)
            : state.step === 'done'
              ? t('outfits.publish.done')
              : state.step === 'error'
                ? t(`outfits.publish.error.${state.reason}`)
                : ''}
        </p>
      </div>
    </section>
  )
}
