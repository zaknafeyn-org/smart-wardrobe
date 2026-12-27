import { EMPTY_FILTERS, type ItemFilters, type ItemSort } from '@smart-wardrobe/database'
import { useSyncExternalStore } from 'react'
import { onSessionReset } from '../../shared/session'
import { EMPTY_SELECTION, type Selection } from './selection'

/** What the grid remembers while the member moves around the app. Lives in memory only and is wiped on sign-out. */
export interface WardrobeSession {
  filters: ItemFilters
  sort: ItemSort
  selecting: boolean
  selection: Selection
  scrollY: number
}
const initial = (): WardrobeSession => ({
  filters: EMPTY_FILTERS,
  sort: 'created_desc',
  selecting: false,
  selection: EMPTY_SELECTION,
  scrollY: 0,
})

export function createSessionStore() {
  let state = initial()
  const subs = new Set<() => void>()
  const emit = () => subs.forEach((f) => f())
  return {
    get: () => state,
    subscribe(f: () => void) {
      subs.add(f)
      return () => void subs.delete(f)
    },
    /** A different filter, sort or view means a different list: the selection and scroll position no longer apply. */
    setFilters(filters: ItemFilters) {
      state = { ...state, filters, selection: EMPTY_SELECTION, selecting: false, scrollY: 0 }
      emit()
    },
    setSort(sort: ItemSort) {
      state = { ...state, sort, selection: EMPTY_SELECTION, selecting: false, scrollY: 0 }
      emit()
    },
    setSelecting(selecting: boolean) {
      state = { ...state, selecting, selection: selecting ? state.selection : EMPTY_SELECTION }
      emit()
    },
    setSelection(selection: Selection) {
      state = { ...state, selection }
      emit()
    },
    /** Silent: scrolling must not re-render the grid. */
    rememberScroll(y: number) {
      state = { ...state, scrollY: y }
    },
    reset() {
      state = initial()
      emit()
    },
  }
}
export const wardrobeSession = createSessionStore()
onSessionReset(() => wardrobeSession.reset())
export const useWardrobeSession = () => useSyncExternalStore(wardrobeSession.subscribe, wardrobeSession.get)
