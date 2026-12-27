import { useEffect, useRef, useState } from 'react'
import { images } from '../wardrobe/thumbs'
import type { Garment } from './use-editor'

/** A garment's decoded size and the downsampled picture the interactive stage draws. */
export interface Asset {
  width: number
  height: number
  preview: HTMLCanvasElement
}
export const PREVIEW_MAX = 512

/** Decodes a stored full-size object. Callers close the bitmap. */
export async function decodeStored(key: string): Promise<ImageBitmap> {
  const res = await fetch(await images.url(key))
  return createImageBitmap(await res.blob())
}

async function loadAsset(key: string): Promise<Asset> {
  const bmp = await decodeStored(key)
  const k = Math.min(1, PREVIEW_MAX / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bmp.width * k))
  c.height = Math.max(1, Math.round(bmp.height * k))
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  const out = { width: bmp.width, height: bmp.height, preview: c }
  bmp.close()
  return out
}

/** Loads each placed garment once. `failed` lists garments whose image could not be read. */
export function useAssets(garments: Record<string, Garment>, ids: readonly string[]) {
  const [assets, setAssets] = useState<Record<string, Asset>>({})
  const [failed, setFailed] = useState<Record<string, true>>({})
  const asked = useRef(new Set<string>())
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    for (const id of ids) {
      const key = garments[id]?.mainKey
      if (asked.current.has(id) || !key) continue
      asked.current.add(id)
      loadAsset(key).then(
        (a) => alive.current && setAssets((m) => ({ ...m, [id]: a })),
        () => alive.current && setFailed((m) => ({ ...m, [id]: true })),
      )
    }
  }, [garments, ids])
  return { assets, failed }
}
