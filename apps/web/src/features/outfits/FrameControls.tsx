import { RATIOS, type Composition, type Ratio } from '@smart-wardrobe/domain'
import { useTranslation } from 'react-i18next'

const KEY: Record<Ratio, string> = { '4:5': 'ratio45', '1:1': 'ratio11', '5:4': 'ratio54' }
const field = 'min-h-11 rounded-card border border-line bg-surface px-3 text-sm'
type Mode = 'white' | 'transparent' | 'custom'
const CREAM = '#f2e6d0'
const isWhite = (bg: string | null) => bg?.toLowerCase() === '#ffffff'
const modeOf = (bg: string | null): Mode => (bg === null ? 'transparent' : isWhite(bg) ? 'white' : 'custom')

/** Frame ratio and background. The background is the composition's own and does not follow the app theme. */
export function FrameControls({
  comp,
  onRatio,
  onBackground,
}: {
  comp: Composition
  onRatio: (r: Ratio) => void
  onBackground: (b: string | null) => void
}) {
  const { t } = useTranslation()
  const e = (k: string) => t(`outfits.editor.${k}`)
  const mode = modeOf(comp.background)
  return (
    <div className="flex flex-wrap items-end gap-3" data-testid="frame-controls">
      <label className="flex flex-col gap-1 text-sm">
        {e('ratio')}
        <select
          className={field}
          value={comp.aspectRatio}
          onChange={(ev) => onRatio(ev.target.value as Ratio)}
        >
          {RATIOS.map((r) => (
            <option key={r} value={r}>
              {e(KEY[r])}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {e('background')}
        <select
          className={field}
          value={mode}
          onChange={(ev) => {
            const v = ev.target.value as Mode
            onBackground(
              v === 'white'
                ? '#ffffff'
                : v === 'transparent'
                  ? null
                  : comp.background && !isWhite(comp.background)
                    ? comp.background
                    : CREAM,
            )
          }}
        >
          <option value="white">{e('bgWhite')}</option>
          <option value="transparent">{e('bgTransparent')}</option>
          <option value="custom">{e('bgCustom')}</option>
        </select>
      </label>
      {mode === 'custom' ? (
        <input
          type="color"
          aria-label={e('bgPick')}
          value={comp.background ?? '#ffffff'}
          onChange={(ev) => onBackground(ev.target.value)}
          className="size-11 rounded-card border border-line bg-surface p-1"
        />
      ) : null}
    </div>
  )
}
