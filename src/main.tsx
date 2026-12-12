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
