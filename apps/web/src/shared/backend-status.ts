import { useSyncExternalStore } from 'react'

// Whether the backend is answering. Fed by the browser client after every request; read by the notices.
let down = false
const listeners = new Set<() => void>()
export function reportBackend(ok: boolean): void {
  if (down === !ok) return
  down = !ok
  listeners.forEach((l) => l())
}
export const useBackendDown = () =>
  useSyncExternalStore(
    (cb) => (listeners.add(cb), () => void listeners.delete(cb)),
    () => down,
    () => false,
  )
