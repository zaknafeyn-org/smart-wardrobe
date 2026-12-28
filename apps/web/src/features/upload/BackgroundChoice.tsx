import { Button } from '@smart-wardrobe/ui'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

export type BackgroundState = 'transparent' | 'removed' | 'unavailable' | 'present'

/** The experimental on-device cutout: shown only when the flag is on. */
export interface SmartCut {
  state: 'idle' | 'working' | 'failed'
  error: string | null
  onStart: () => void
  onCancel: () => void
}

/** How far from the background colour is removed, and the option for enclosed areas; moves are live, commits settle. */
export interface Tuning {
  /** The value shown (committed or being dragged). */
  tolerance: number
  /** The slider's upper end. */
  max: number
  /** The automatic value the app first chose, marked on the slider and restored by reset. */
  auto: number
  enclosed: boolean
  /** Transient preview picture while the slider moves; null shows the committed picture. */
  liveUrl: string | null
  busy: boolean
  onMove: (tolerance: number) => void
  onCommit: (tolerance: number) => void
  onEnclosed: (on: boolean) => void
  onReset: () => void
  /** Pointer down or focus: open the preview session ahead of the first move. */
  onWarm: () => void
}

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
  tuning,
  smart,
  compact = false,
}: {
  background: BackgroundState | null
  originalUrl: string | null
  resultUrl: string | null
  busy: boolean
  onChange: (cutout: boolean) => void
  tuning?: Tuning
  /** The experimental on-device cutout, offered only when the colour method could not separate the photo. */
  smart?: SmartCut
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
              src={tuning?.liveUrl ?? resultUrl}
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
      {tuning && background === 'unavailable' ? (
        <p role="status" data-testid="cutout-too-much" className="text-xs text-danger">
          {t('upload.background.tooMuch')}
        </p>
      ) : null}
      {tuning ? <CutoutControl tuning={tuning} compact={compact} /> : null}
      {smart && background === 'unavailable' ? (
        <div className="flex flex-col gap-1" data-testid="smart-cutout" data-state={smart.state}>
          {smart.state === 'working' ? (
            <>
              <p role="status">{t('upload.background.smartWorking')}</p>
              <Button variant="secondary" onClick={smart.onCancel}>
                {t('upload.background.smartCancel')}
              </Button>
            </>
          ) : (
            <>
              {smart.state === 'failed' && smart.error ? (
                <p role="alert" className="text-danger" data-testid="smart-error">
                  {t(`upload.background.smartError.${smart.error}`)}
                </p>
              ) : null}
              <Button variant="secondary" disabled={busy} onClick={smart.onStart}>
                {t('upload.background.smartOffer')}
              </Button>
              <p className="text-xs text-muted">{t('upload.background.smartHint')}</p>
            </>
          )}
        </div>
      ) : null}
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

/** The tolerance slider and the enclosed-areas checkbox. Moving is live; releasing (or pausing) commits. */
export function CutoutControl({ tuning, compact }: { tuning: Tuning; compact: boolean }) {
  const { t } = useTranslation()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const down = useRef(false) // a drag commits on release, not on a pause
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), [])
  const commit = (v: number) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    tuning.onCommit(v)
  }
  const move = (v: number) => {
    tuning.onMove(v)
    if (timer.current) clearTimeout(timer.current)
    if (!down.current) timer.current = setTimeout(() => commit(v), 500) // keyboards and assistive tech have no "release"
  }
  const pct = (tuning.auto / tuning.max) * 100
  return (
    <div className="flex flex-col gap-2" data-testid="cutout-control">
      <label className="flex flex-col gap-1">
        <span className="font-medium">{t('upload.background.tolerance')}</span>
        <input
          type="range"
          min={0}
          max={tuning.max}
          step={1}
          value={tuning.tolerance}
          data-testid="cutout-slider"
          aria-valuetext={t('upload.background.toleranceValue', {
            value: tuning.tolerance,
            auto: tuning.auto,
          })}
          onPointerDown={() => {
            down.current = true
            tuning.onWarm()
          }}
          onFocus={tuning.onWarm}
          onChange={(e) => move(Number(e.target.value))}
          onPointerUp={(e) => {
            down.current = false
            commit(Number((e.target as HTMLInputElement).value))
          }}
          onPointerCancel={() => (down.current = false)}
          onKeyUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
          className={compact ? 'w-40' : 'w-full max-w-sm'}
        />
        <span className="flex max-w-sm justify-between text-xs text-muted">
          <span>{t('upload.background.exact')}</span>
          <span>{t('upload.background.nearby')}</span>
        </span>
        <span className="relative h-3 max-w-sm text-[10px] text-muted" aria-hidden>
          <span className="absolute -translate-x-1/2" style={{ left: `${pct}%` }}>
            ▲ {t('upload.background.autoMarker')}
          </span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={tuning.tolerance === tuning.auto} onClick={tuning.onReset}>
          {t('upload.background.resetAuto')}
        </Button>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            data-testid="cutout-enclosed"
            checked={tuning.enclosed}
            onChange={(e) => tuning.onEnclosed(e.target.checked)}
          />
          {t('upload.background.enclosed')}
        </label>
      </div>
      <p className="text-xs text-muted">{t('upload.background.enclosedHint')}</p>
    </div>
  )
}
