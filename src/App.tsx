import { lazy, Suspense, useEffect, type ComponentType } from 'react'
import { useStore } from './lib/store'
import { useChat } from './ai/chat'
import { Nav } from './components/Nav'
import { Assistant } from './components/Assistant'
import { MobileShell } from './components/MobileShell'
import { useViewport } from './lib/viewport'
import { smoothly } from './lib/transition'
import { Toast } from './components/Toast'
import { CardWaves } from './components/CardWaves'
import { Overview } from './pages/Overview'
import { PlanSetup } from './components/PlanSetup'
import { useReminders } from './lib/reminders'
import { useRoutes } from './lib/routes'
import { useNoteFileSync } from './lib/noteFile'
import { useAutoBackupLoop } from './lib/autoBackup'
import { captureReferral } from './lib/invite'
import { AuthScreens } from './components/Auth'
import { useAuth } from './lib/auth'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useSlidingPills } from './components/motionKit'
import { PageSkeleton } from './components/Skeleton'

// Home ships in the main bundle so the first screen paints at once; every other page loads on
// demand (a skeleton shows while it does) and is fetched quietly in the background after start-up,
// so moving between pages stays instant.
const LOADERS = {
  New: () => import('./pages/New').then((m) => ({ default: m.New })),
  Accounts: () => import('./pages/Accounts').then((m) => ({ default: m.Accounts })),
  Contacts: () => import('./pages/Contacts').then((m) => ({ default: m.Contacts })),
  Ledger: () => import('./pages/Ledger').then((m) => ({ default: m.Ledger })),
  Balance: () => import('./pages/Balance').then((m) => ({ default: m.Balance })),
  Note: () => import('./pages/Note').then((m) => ({ default: m.Note })),
  Statements: () => import('./pages/Statements').then((m) => ({ default: m.Statements })),
  Settings: () => import('./pages/Settings').then((m) => ({ default: m.Settings })),
  Bills: () => import('./pages/Bills').then((m) => ({ default: m.Bills })),
  Bank: () => import('./pages/Bank').then((m) => ({ default: m.Bank })),
  Profile: () => import('./pages/Profile').then((m) => ({ default: m.Profile })),
  Chats: () => import('./pages/Chats').then((m) => ({ default: m.Chats })),
  Notifications: () => import('./pages/Notifications').then((m) => ({ default: m.Notifications })),
  PlanPage: () => import('./pages/Plan').then((m) => ({ default: m.PlanPage })),
}
const L = Object.fromEntries(Object.entries(LOADERS).map(([k, load]) => [k, lazy(load)])) as unknown as { [K in keyof typeof LOADERS]: ComponentType }
function usePrefetchPages() {
  useEffect(() => {
    const go = () => Object.values(LOADERS).forEach((load) => void load().catch(() => {}))
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    const id = ric ? ric(go, { timeout: 2500 }) : window.setTimeout(go, 1200)
    return () => { if (!ric) clearTimeout(id) }
  }, [])
}

// Agentation: click-to-annotate feedback toolbar for working with AI agents. Dev builds only.
const Agentation = import.meta.env.DEV ? lazy(() => import('agentation').then((m) => ({ default: m.Agentation }))) : null

const PAGES = {
  new: L.New,
  overview: Overview,
  plan: L.PlanPage,
  accounts: L.Accounts,
  contacts: L.Contacts,
  ledger: L.Ledger,
  balance: L.Balance,
  bills: L.Bills,
  note: L.Note,
  statements: L.Statements,
  bank: L.Bank,
  settings: L.Settings,
  profile: L.Profile,
  chats: L.Chats,
  notifications: L.Notifications,
}

function useTheme() {
  const theme = useStore((s) => s.theme)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
}

/** Remember the shell's shape so the next launch's skeleton matches it. */
function useShellSnapshot(page: string) {
  const nav = useStore((s) => s.navCollapsed)
  const theme = useStore((s) => s.theme)
  const kash = useChat((c) => c.open)
  useEffect(() => {
    try { localStorage.setItem('kashalo:shell', JSON.stringify({ nav, theme, kash: kash && page !== 'new' })) } catch { /* storage full or blocked */ }
  }, [nav, theme, kash, page])
}

export default function App() {
  useTheme()
  const page = useStore((s) => s.page)
  const Page = PAGES[page] ?? Overview
  useShellSnapshot(page)
  const vp = useViewport()
  // Phones scroll the document: start each page at the top.
  useEffect(() => { if (vp === 'phone') window.scrollTo(0, 0) }, [page, vp])
  // On a phone, Kash is already full screen: the full-screen page becomes the Kash sheet.
  useEffect(() => {
    if (vp !== 'phone' || page !== 'new') return
    const st = useStore.getState()
    st.setPage(st.lastPage && st.lastPage !== 'new' ? st.lastPage : 'overview')
    useChat.getState().setOpen(true)
  }, [page, vp])
  // Redraw amounts when the display currency or its rate changes.
  const fmt = useStore((s) => `${s.currency}:${s.displayCurrency}:${s.rates?.[s.displayCurrency]}:${s.rates?.[s.currency]}`)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && (e.key === 'k' || e.key === 'j')) {
        e.preventDefault()
        const chat = useChat.getState()
        const store = useStore.getState()
        if (e.key === 'j') {
          smoothly(() => {
            if (store.page === 'new') {
              chat.setOpen(true)
              store.setPage(store.lastPage === 'new' ? 'overview' : store.lastPage)
            } else chat.toggle()
          })
        } else {
          smoothly(() => store.setPage('new'))
          setTimeout(() => document.getElementById('kash-input')?.focus(), 30)
        }
      }
      if (mod && (e.key === '\\' || e.key === 'b')) {
        const el = document.activeElement
        if (e.key === 'b' && el && ['INPUT', 'TEXTAREA'].includes(el.tagName)) return
        e.preventDefault()
        useStore.getState().toggleNav()
      }
      if (mod && e.key === 'z' && !e.shiftKey) {
        const el = document.activeElement
        if (el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return
        e.preventDefault()
        useStore.getState().undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useReminders()
  useRoutes()
  useNoteFileSync()
  useAutoBackupLoop()
  useSlidingPills()
  usePrefetchPages()

  // Live exchange rates: on start, then every half hour (it only fetches when they're a few hours old).
  useEffect(() => {
    void useStore.getState().refreshRates()
    captureReferral()
    const t = setInterval(() => { void useStore.getState().refreshRates(); useStore.getState().syncBank() }, 30 * 60 * 1000)
    return () => clearInterval(t)
  }, [])

  // First visit on this device: welcome first. Later, offer the plan chooser once, after the page settles.
  useEffect(() => {
    if (!useStore.getState().welcomed && !useAuth.getState().session) useAuth.getState().open('welcome')
    const t = setTimeout(() => {
      const st = useStore.getState()
      if (!st.welcomed) return
      if (!st.plan && !st.planPrompted && st.accounts.length && !useAuth.getState().screen) st.setPlanSetup('choose')
    }, 900)
    return () => clearTimeout(t)
  }, [])

  return (
    <div className={`shell soft-on vp-${vp}`}>
      <Nav />
      <main className="main soft-stage">
        <div className={`main-inner soft-panel ${page === 'new' ? 'full' : ''}`}>
          <ErrorBoundary key={page} scope="page" onHome={() => useStore.getState().setPage('overview')}>
            <Suspense fallback={<PageSkeleton home={page === 'overview'} />}>
              <Page key={fmt} />
            </Suspense>
          </ErrorBoundary>
        </div>
      </main>
      <Assistant hidden={page === 'new'} />
      <MobileShell />
      <PlanSetup />
      <AuthScreens />
      <Toast />
      <CardWaves />
      {Agentation && (
        <Suspense fallback={null}>
          <Agentation className="kashalo-agentation" />
        </Suspense>
      )}
    </div>
  )
}
