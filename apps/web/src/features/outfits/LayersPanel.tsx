import { topDown } from '@smart-wardrobe/outfit-editor'
import type { Composition } from '@smart-wardrobe/domain'
import { useTranslation } from 'react-i18next'
import { useImageUrl } from '../wardrobe/use-items'
import type { Garment } from './use-editor'

/** Top of the stack first. Every layer is a button, so selection never depends on hitting it on the canvas. */
export function LayersPanel({
  comp,
  garments,
  selected,
  failed,
  onSelect,
}: {
  comp: Composition
  garments: Record<string, Garment>
  selected: string | null
  failed: Record<string, true>
  onSelect: (id: string) => void
}) {
  const { t } = useTranslation()
  const rows = topDown(comp)
  if (!rows.length) return <p className="text-sm text-muted">{t('outfits.editor.noLayers')}</p>
  return (
    <ol aria-label={t('outfits.editor.layers')} className="flex flex-col gap-1" data-testid="layers">
      {rows.map((p) => {
        const g = garments[p.clothingId]
        const name = g?.name ?? t('outfits.editor.unnamed')
        return (
          <li key={p.clothingId}>
            <button
              type="button"
              data-layer-id={p.clothingId}
              aria-pressed={selected === p.clothingId}
              aria-label={[
                t('outfits.editor.selectLayer', { name }),
                g?.archived ? `(${t('outfits.editor.archivedGarment')})` : '',
                failed[p.clothingId] ? t('outfits.editor.imageFailed') : '',
                `${Math.round(p.rotation)}°`,
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => onSelect(p.clothingId)}
              className={`flex min-h-11 w-full items-center gap-2 rounded-card border px-2 text-left text-sm ${selected === p.clothingId ? 'border-fg bg-line' : 'border-line'}`}
            >
              <LayerThumb thumbKey={g?.thumbKey} />
              <span className="min-w-0 flex-1 truncate">
                {name}
                {g?.archived ? (
                  <span className="ml-1 text-xs text-muted">({t('outfits.editor.archivedGarment')})</span>
                ) : null}
              </span>{' '}
              {failed[p.clothingId] ? (
                <span className="text-danger">{t('outfits.editor.imageFailed')}</span>
              ) : null}
              <span className="text-muted" data-testid="layer-rotation" data-layer={name}>
                {Math.round(p.rotation)}°
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}
function LayerThumb({ thumbKey }: { thumbKey: string | null | undefined }) {
  const url = useImageUrl(thumbKey)
  return (
    <span className="block size-8 shrink-0 overflow-hidden rounded-card bg-line">
      {url ? <img src={url} alt="" className="size-full object-contain" /> : null}
    </span>
  )
}
