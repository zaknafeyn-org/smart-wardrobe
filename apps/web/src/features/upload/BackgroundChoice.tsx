import { Button } from '@smart-wardrobe/ui'
import { useTranslation } from 'react-i18next'

export type BackgroundState = 'transparent' | 'removed' | 'unavailable' | 'present'

export const CHECKER =
  'bg-[length:12px_12px] bg-[position:0_0,6px_6px] [background-image:conic-gradient(#d9d8d2_25%,#f3f2ee_0_50%,#d9d8d2_0_75%,#f3f2ee_0)]'

/**
 * The background offer for one chosen photo: nothing when it is already transparent; otherwise the original beside the
 * result over a checkerboard with undo, a note when the background was kept, or why it could not be removed.
 * Uploading with the background is always possible, so this only informs and toggles.
 */
export function BackgroundChoice({
  background,
  originalUrl,
  resultUrl,
  busy,
  onChange,
  compact = false,
}: {
  background: BackgroundState | null
  originalUrl: string | null
  resultUrl: string | null
  busy: boolean
  onChange: (cutout: boolean) => void
  compact?: boolean
}) {
  const { t } = useTranslation()
  if (!background || background === 'transparent') return null
  const size = compact ? 'w-16' : 'w-32'
  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="background-choice" data-background={background}>
      {background === 'removed' && originalUrl && resultUrl ? (
        <div className="flex gap-3">
          <figure className="flex flex-col gap-1">
            <img
              src={originalUrl}
              alt={t('upload.background.originalAlt')}
              className={`${size} rounded-card border border-line object-contain`}
            />
            <figcaption className="text-xs text-muted">{t('upload.background.original')}</figcaption>
          </figure>
          <figure className="flex flex-col gap-1">
            <img
              src={resultUrl}
              alt={t('upload.background.resultAlt')}
              data-testid="cutout-result"
              className={`${size} rounded-card border border-line object-contain ${CHECKER}`}
            />
            <figcaption className="text-xs text-muted">{t('upload.background.result')}</figcaption>
          </figure>
        </div>
      ) : null}
      <p role="status" className="text-muted">
        {background === 'removed'
          ? t('upload.background.removed')
          : background === 'present'
            ? t('upload.background.kept')
            : t('upload.background.unavailable')}
      </p>
      {background === 'removed' ? (
        <Button variant="secondary" disabled={busy} onClick={() => onChange(false)}>
          {t('upload.background.undo')}
        </Button>
      ) : null}
      {background === 'present' ? (
        <Button variant="secondary" disabled={busy} onClick={() => onChange(true)}>
          {t('upload.background.redo')}
        </Button>
      ) : null}
    </div>
  )
}
