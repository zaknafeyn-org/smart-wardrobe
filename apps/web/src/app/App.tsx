import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HealthBadge } from '../features/health'

const queryClient = new QueryClient()

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <main>
        <h1>Smart Wardrobe</h1>
        <HealthBadge />
      </main>
    </QueryClientProvider>
  )
}
