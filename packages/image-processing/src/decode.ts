import { ImageError } from './process'
import { LIMITS } from './encode'
import type { Rgba } from './pixels'

/** Decodes with EXIF orientation applied by the platform decoder. Runs in a worker or the main thread. */
export async function decodeFile(file: Blob): Promise<Rgba> {
  if (file.size > LIMITS.sourceBytes) throw new ImageError('too_large') // refused before any decode work
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new ImageError('undecodable')
  }
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new ImageError('undecodable')
    ctx.drawImage(bmp, 0, 0)
    const d = ctx.getImageData(0, 0, bmp.width, bmp.height)
    return { width: d.width, height: d.height, data: d.data }
  } finally {
    bmp.close()
  }
}
