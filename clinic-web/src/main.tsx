import React from 'react'
import ReactDOM from 'react-dom/client'
import { Toaster } from 'sonner'
import App from './App'
import './index.css'
import { applyBrandTheme } from './config/clinic'
import { ErrorBoundary } from './components/ErrorBoundary'
import { initSystemTheme } from './lib/theme'

initSystemTheme()

applyBrandTheme()

// Ensure any stale cached PWA service worker updates cleanly on load
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => {
      registration.update().catch(() => {})
    })
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
      <Toaster richColors position="top-right" />
    </ErrorBoundary>
  </React.StrictMode>,
)
