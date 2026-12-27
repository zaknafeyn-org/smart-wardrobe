// Pure RGBA pixel operations (no DOM) so they are unit-testable and run unchanged inside a worker.
export type Rgba = { width: number; height: number; data: Uint8ClampedArray }

export const make = (width: number, height: number): Rgba => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4),
})

/** Quarter turns clockwise (any integer; normalized to 0..3). */
export function rotateQuarter(img: Rgba, turns: number): Rgba {
  const t = ((turns % 4) + 4) % 4
  if (t === 0) return img
  const swap = t % 2 === 1
  const out = make(swap ? img.height : img.width, swap ? img.width : img.height)
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      const [nx, ny] =
        t === 1
          ? [img.height - 1 - y, x]
          : t === 2
            ? [img.width - 1 - x, img.height - 1 - y]
            : [y, img.width - 1 - x]
      out.data.set(
        img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4),
        (ny! * out.width + nx!) * 4,
      )
    }
  return out
}

export function flipHorizontal(img: Rgba): Rgba {
  const out = make(img.width, img.height)
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++)
      out.data.set(
        img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4),
        (y * img.width + (img.width - 1 - x)) * 4,
      )
  return out
}

export type Rect = { x: number; y: number; width: number; height: number }

/** Crops to a rectangle clamped to the image. Throws on an empty result. */
export function crop(img: Rgba, r: Rect): Rgba {
  const x0 = Math.max(0, Math.floor(r.x)),
    y0 = Math.max(0, Math.floor(r.y))
  const x1 = Math.min(img.width, Math.ceil(r.x + r.width)),
    y1 = Math.min(img.height, Math.ceil(r.y + r.height))
  if (x1 <= x0 || y1 <= y0) throw new Error('empty_crop')
  const out = make(x1 - x0, y1 - y0)
  for (let y = y0; y < y1; y++)
    out.data.set(
      img.data.subarray((y * img.width + x0) * 4, (y * img.width + x1) * 4),
      (y - y0) * out.width * 4,
    )
  return out
}

/** True when any pixel is not fully opaque. */
export function hasTransparency(img: Rgba): boolean {
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i]! < 255) return true
  return false
}

/** Bounding box of pixels whose alpha exceeds the threshold, or null when the image is entirely transparent. */
export function contentBounds(img: Rgba, threshold = 8): Rect | null {
  let minX = img.width,
    minY = img.height,
    maxX = -1,
    maxY = -1
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++)
      if (img.data[(y * img.width + x) * 4 + 3]! > threshold) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
  return maxX < 0 ? null : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
}

/** Removes fully transparent margins. An image with no visible pixels is returned unchanged. */
export function trimTransparent(img: Rgba, threshold = 8): Rgba {
  const b = contentBounds(img, threshold)
  if (!b || (b.width === img.width && b.height === img.height)) return img
  return crop(img, b)
}

/** Area-average downscale (alpha-weighted so edges do not fringe) so the longest side is at most `maxSide`. Never upscales. */
export function fitWithin(img: Rgba, maxSide: number): Rgba {
  const longest = Math.max(img.width, img.height)
  if (longest <= maxSide) return img
  const k = maxSide / longest
  const w = Math.max(1, Math.round(img.width * k)),
    h = Math.max(1, Math.round(img.height * k))
  const out = make(w, h)
  for (let oy = 0; oy < h; oy++) {
    const y0 = (oy * img.height) / h,
      y1 = ((oy + 1) * img.height) / h
    for (let ox = 0; ox < w; ox++) {
      const x0 = (ox * img.width) / w,
        x1 = ((ox + 1) * img.width) / w
      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        wsum = 0
      for (let y = Math.floor(y0); y < Math.ceil(y1); y++) {
        const wy = Math.min(y + 1, y1) - Math.max(y, y0)
        for (let x = Math.floor(x0); x < Math.ceil(x1); x++) {
          const wt = wy * (Math.min(x + 1, x1) - Math.max(x, x0))
          const i = (y * img.width + x) * 4
          const al = img.data[i + 3]!
          r += img.data[i]! * al * wt
          g += img.data[i + 1]! * al * wt
          b += img.data[i + 2]! * al * wt
          a += al * wt
          wsum += wt
        }
      }
      const o = (oy * w + ox) * 4
      if (a > 0) {
        out.data[o] = r / a
        out.data[o + 1] = g / a
        out.data[o + 2] = b / a
      }
      out.data[o + 3] = a / wsum
    }
  }
  return out
}
