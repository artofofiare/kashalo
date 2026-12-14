import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/globals.css'
import './styles/index.css'
import './styles/boardui-bridge.css'
import './styles/motion.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { bootAccounts } from './lib/accountData'

// Find the server and load the signed-in account's data before the first paint, so a guest's
// data never flashes up for a signed-in person. Without a server this settles at once.
void bootAccounts().catch(() => {}).finally(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary scope="app">
      <App />
    </ErrorBoundary>
  </StrictMode>,
))

// Installable app: cache the shell so Kashalo opens instantly, even offline. Production builds on
// http(s) only, so dev servers and the Mac app's own file loading are never cached.
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then((reg) => {
      const urls = performance.getEntriesByType('resource').map((r) => r.name).concat(location.href.split('#')[0])
      reg.active?.postMessage({ type: 'cache-urls', urls })
    }).catch(() => {})
  })
}
