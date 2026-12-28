import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActiveAuth } from '../auth'

const item = { id: 'a', name: 'Item 001', archivedAt: null, favorite: false }
const page = { data: { pages: [{ items: [item] }] }, isSuccess: true }
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({ useSearch: () => ({}), useNavigate: () => vi.fn() }),
  Link: () => null,
  useRouterState: () => false,
}))
vi.mock('../categories', () => ({ useTaxonomy: () => ({ data: [] }), displayName: () => '' }))
vi.mock('../dictionaries', () => ({ useDictionary: () => ({ data: [] }) }))
vi.mock('./FilterSheet', () => ({ FilterSheet: () => null }))
vi.mock('./ItemDialog', () => ({ ItemDialog: () => null }))
vi.mock('./ItemCard', () => ({
  ItemCard: ({ onToggle }: { onToggle: () => void }) => <button onClick={onToggle}>card</button>,
}))
vi.mock('./use-grid-columns', () => ({ useGridColumns: () => 2 }))
vi.mock('./use-items', () => ({
  isUuid: () => false,
  useItem: () => ({ data: undefined, isPending: false }),
  useItemActions: () => ({}),
  useItems: () => page,
}))
import { ClothesScreen } from './ClothesScreen'
import { wardrobeSession } from './session-store'

const auth = { userId: 'u', account: { settings: null } } as unknown as ActiveAuth

describe('ClothesScreen search and selection', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    wardrobeSession.reset()
  })
  afterEach(() => vi.useRealTimers())

  it('selecting right after typing applies the search at once and is not undone when the pause ends', () => {
    render(<ClothesScreen auth={auth} />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Item' } })
    expect(wardrobeSession.get().filters.search).toBe('') // still inside the pause
    fireEvent.click(screen.getByRole('button', { name: 'clothes.select' }))
    fireEvent.click(screen.getByRole('button', { name: 'card' }))
    act(() => void vi.advanceTimersByTime(1000))
    expect(wardrobeSession.get().filters.search).toBe('Item')
    expect(wardrobeSession.get().selecting).toBe(true)
    expect([...wardrobeSession.get().selection]).toEqual(['a'])
    expect(screen.getByTestId('bulk-bar')).toBeVisible()
  })
})
