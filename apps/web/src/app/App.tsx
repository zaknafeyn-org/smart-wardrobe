import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { I18nextProvider } from 'react-i18next'
import { i18next } from '../shared/i18n'
import { router } from './router'
import { ConnectionNotices } from './ConnectionNotices'

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } })

export function App() {
  return (
    <I18nextProvider i18n={i18next}>
      <QueryClientProvider client={queryClient}>
        <ConnectionNotices />
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>
  )
}
