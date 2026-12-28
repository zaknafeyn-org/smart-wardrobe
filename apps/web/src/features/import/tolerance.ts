import { MAX_SLIDER_TOLERANCE } from '@smart-wardrobe/image-processing'
import type { Sample } from './use-import'

export { MAX_SLIDER_TOLERANCE }

/** Where the archive-wide slider starts: the middle of the sample photos' own automatic values. */
export function importAuto(samples: Sample[]): number {
  const v = samples.flatMap((s) => (s.auto === null ? [] : [s.auto])).sort((a, b) => a - b) // no wall: no value
  return v[Math.floor(v.length / 2)] ?? 12
}
