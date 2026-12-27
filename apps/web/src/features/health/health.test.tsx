import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const getAppMeta = vi.fn()
vi.mock('@smart-wardrobe/database', () => ({
  getAppMeta: (...a: unknown[]) => getAppMeta(...a),
  createAppClient: () => ({}),
}))
import { HealthBadge } from './HealthBadge'

const wrap = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HealthBadge />
    </QueryClientProvider>,
  )

describe('HealthBadge', () => {
  it('shows the seeded schema version', async () => {
    getAppMeta.mockResolvedValueOnce({ key: 'schema_version', value: 'phase-1-baseline' })
    wrap()
    expect(await screen.findByTestId('schema-version')).toHaveTextContent('phase-1-baseline')
  })
  it('shows a translated-ready unavailable state on failure', async () => {
    getAppMeta.mockRejectedValueOnce(new Error('boom'))
    wrap()
    expect(await screen.findByRole('alert')).toHaveTextContent('Backend unavailable')
  })
})
