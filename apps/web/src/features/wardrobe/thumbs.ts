import { downloadObject } from '@smart-wardrobe/database'
import { onSessionReset } from '../../shared/session'
import { getClient } from '../../shared/supabase'

/** Runs at most `n` tasks at once. */
export function createLimiter(n: number) {
  let active = 0
  const queue: (() => void)[] = []
  const next = () => {
    if (active >= n) return
    queue.shift()?.call(null)
  }
  return <T>(task: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      queue.push(() => {
        active++
        task()
          .then(resolve, reject)
          .finally(() => {
            active--
            next()
          })
      })
      next()
    })
}

/** Object URLs keyed by immutable storage key: one download per image per session, revoked on reset. */
export function createImageCache(
  load: (key: string) => Promise<Blob>,
  limit = 6,
  make = URL.createObjectURL,
  revoke = URL.revokeObjectURL,
) {
  const urls = new Map<string, Promise<string>>()
  const run = createLimiter(limit)
  return {
    url(key: string): Promise<string> {
      let p = urls.get(key)
      if (!p) {
        p = run(() => load(key)).then(make)
        p.catch(() => urls.delete(key)) // a failure is not cached, so the next view retries
        urls.set(key, p)
      }
      return p
    },
    async clear() {
      const all = [...urls.values()]
      urls.clear()
      for (const p of all) await p.then(revoke, () => undefined)
    },
    size: () => urls.size,
  }
}
export const images = createImageCache((key) => downloadObject(getClient(), key))
onSessionReset(() => void images.clear())
