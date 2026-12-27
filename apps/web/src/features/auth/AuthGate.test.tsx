import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthState } from './use-auth'

let state: AuthState = { kind: 'loading' }
const signOut = vi.fn()
vi.mock('./use-auth', () => ({
  useAuthState: () => state,
  useSignOut: () => signOut,
  useSignIn: () => ({ google: vi.fn(), password: vi.fn(), testLoginEnabled: false }),
}))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
import { AuthGate } from './AuthGate'

const gate = () => render(<AuthGate>{(a) => <p>private for {a.userId}</p>}</AuthGate>)

describe('AuthGate', () => {
  beforeEach(() => signOut.mockReset())
  it('shows a status while loading and never children', () => {
    state = { kind: 'loading' }
    gate()
    expect(screen.getByRole('status')).toHaveTextContent('common.loading')
    expect(screen.queryByText(/private for/)).toBeNull()
  })
  it('shows sign-in when signed out and no private content', () => {
    state = { kind: 'signed-out' }
    gate()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('auth.title')
    expect(screen.getByRole('button', { name: 'auth.google' })).toBeVisible()
    expect(screen.queryByText(/private for/)).toBeNull()
  })
  it('denied and suspended users see only a notice with sign-out', async () => {
    for (const [kind, title] of [
      ['denied', 'auth.pendingTitle'],
      ['suspended', 'auth.suspendedTitle'],
    ] as const) {
      state = { kind, userId: 'u' }
      const { unmount } = gate()
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
      expect(screen.queryByText(/private for/)).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'auth.signOut' }))
      unmount()
    }
    expect(signOut).toHaveBeenCalledTimes(2)
  })
  it('errors offer retry and sign-out', async () => {
    const retry = vi.fn()
    state = { kind: 'error', userId: 'u', retry }
    gate()
    await userEvent.click(screen.getByRole('button', { name: 'common.retry' }))
    expect(retry).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'auth.signOut' })).toBeVisible()
  })
  it('renders children only for an active member', () => {
    state = {
      kind: 'active',
      userId: 'u1',
      account: { membership: { role: 'user', status: 'active' }, profile: null, settings: null },
    }
    gate()
    expect(screen.getByText('private for u1')).toBeVisible()
  })
})
