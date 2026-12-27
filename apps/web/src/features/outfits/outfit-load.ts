import { garmentsFor, getOutfit, type AppClient, type OutfitMeta } from '@smart-wardrobe/database'
import { emptyComposition, type Composition } from '@smart-wardrobe/domain'
import { EMPTY_META } from '@smart-wardrobe/database'
import type { Garment } from './use-editor'

/** Everything the editor needs to start on an outfit. */
export interface Start {
  id: string
  /** Last revision known to the server; 0 for an outfit that has never been saved. */
  revision: number
  comp: Composition
  meta: OutfitMeta
  garments: Record<string, Garment>
  /** The version the member sees in the grid, which a draft never changes. */
  hasPublished: boolean
  hasDraft: boolean
}

export const newStart = (): Start => ({
  id: crypto.randomUUID(),
  revision: 0,
  comp: emptyComposition(),
  meta: EMPTY_META,
  garments: {},
  hasPublished: false,
  hasDraft: false,
})

/** The draft if there is one, otherwise the publication to start a new draft from. Null when it does not exist. */
export async function loadStart(c: AppClient, id: string): Promise<Start | null> {
  const rec = await getOutfit(c, id)
  if (!rec) return null
  const doc = rec.draft ?? rec.published
  if (!doc) return null
  const refs = await garmentsFor(
    c,
    doc.composition.items.map((p) => p.clothingId),
  )
  const garments: Record<string, Garment> = {}
  for (const r of refs)
    garments[r.id] = {
      id: r.id,
      name: r.name,
      thumbKey: r.thumbKey,
      mainKey: r.mainKey,
      archived: r.archived,
    }
  return {
    id: rec.id,
    revision: rec.revision,
    comp: doc.composition,
    meta: doc.meta,
    garments,
    hasPublished: !!rec.published,
    hasDraft: !!rec.draft,
  }
}
