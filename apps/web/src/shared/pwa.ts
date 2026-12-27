import { useSyncExternalStore } from 'react'

// ---- online state, from the browser's own events
const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}
export const useOnline = () =>
  useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  )

// ---- a waiting version of the app. Never applied by itself: a reload under the editor would lose unsaved work.
let waiting = false
let apply: (() => Promise<void>) | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
export const useUpdateReady = () =>
  useSyncExternalStore(
    (cb) => (listeners.add(cb), () => void listeners.delete(cb)),
    () => waiting,
    () => false,
  )
export const reloadForUpdate = () => void apply?.()

/** Registers the shell-only worker. Only in a built app: the dev server and the browser tests never see a worker. */
export async function registerWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const { registerSW } = await import('virtual:pwa-register')
  const update = registerSW({
    onNeedRefresh() {
      waiting = true
      emit()
    },
  })
  apply = () => update(true)
}

/** A page restored from the back-forward cache after sign-out must not show what was on screen: reload to the sign-in gate. */
export function guardRestoredPages(reload: () => void = () => window.location.reload()): void {
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return
    const signedIn = Object.keys(localStorage).some((k) => /^sb-.*-auth-token$/.test(k))
    if (!signedIn) reload()
  })
}
