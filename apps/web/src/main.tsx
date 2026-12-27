import '@smart-wardrobe/ui/tokens.css'
import { applyTheme } from '@smart-wardrobe/ui'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { captureInvite } from './features/auth'
import { readStoredTheme } from './features/profile'
import { i18next } from './shared/i18n'
import { guardRestoredPages, registerWorker } from './shared/pwa'

// Before first paint: apply device-level theme and language, and move any invitation token out of the URL.
applyTheme(readStoredTheme())
document.documentElement.lang = i18next.language
captureInvite()
guardRestoredPages()
void registerWorker()
createRoot(document.getElementById('root')!).render(<App />)
