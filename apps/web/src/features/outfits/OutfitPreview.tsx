import type { OutfitCard } from './use-outfits'
import { useImageUrl } from '../wardrobe/use-items'

const ASPECT = { '1:1': '1 / 1', '5:4': '5 / 4', '4:5': '4 / 5' } as const

/** The stored preview of a publication in its frame ratio, or an empty frame while there is none. */
export function OutfitPreview({ card }: { card: Pick<OutfitCard, 'previewThumbKey' | 'ratio'> }) {
  const url = useImageUrl(card.previewThumbKey)
  return (
    <span
      className="flex items-center justify-center overflow-hidden rounded bg-line"
      style={{ aspectRatio: ASPECT[card.ratio] }}
    >
      {url ? <img src={url} alt="" className="h-full w-full object-contain" /> : null}
    </span>
  )
}
