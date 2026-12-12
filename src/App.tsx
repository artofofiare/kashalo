import { lazy, Suspense, useEffect } from 'react'
import { useStore } from './lib/store'
import { useChat } from './ai/chat'
import { Nav } from './components/Nav'
import { Assistant } from './components/Assistant'
import { smoothly } from './lib/transition'
import { Toast } from './components/Toast'
import { CardWaves } from './components/CardWaves'
import { New } from './pages/New'
import { Overview } from './pages/Overview'
import { Accounts } from './pages/Accounts'
import { Contacts } from './pages/Contacts'
import { Ledger } from './pages/Ledger'
import { Balance } from './pages/Balance'
import { Note } from './pages/Note'
import { Statements } from './pages/Statements'
import { Settings } from './pages/Settings'
import { PlanPage } from './pages/Plan'
import { PlanSetup } from './components/PlanSetup'
import { Bills } from './pages/Bills'
import { Bank } from './pages/Bank'
import { Profile } from './pages/Profile'
import { Chats } from './pages/Chats'
import { Notifications } from './pages/Notifications'
import { useReminders } from './lib/reminders'
import { useRoutes } from './lib/routes'
import { useNoteFileSync } from './lib/noteFile'
import { useAutoBackupLoop } from './lib/autoBackup'
import { captureReferral } from './lib/invite'
import { AuthScreens } from './components/Auth'
import { useAuth } from './lib/auth'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useSlidingPills } from './components/motionKit'

// Agentation: click-to-annotate feedback toolbar for working with AI agents. Dev builds only.
const Agentation = import.meta.env.DEV ? lazy(() => import('agentation').then((m) => ({ default: m.Agentation }))) : null

const PAGES = {
  new: New,
  overview: Overview,
  plan: PlanPage,
  accounts: Accounts,
  contacts: Contacts,
  ledger: Ledger,
  balance: Balance,
  bills: Bills,
  note: Note,
  statements: Statements,
  bank: Bank,
  settings: Settings,
  profile: Profile,
  chats: Chats,
  notifications: Notifications,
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

export default function App() {
  useTheme()
  const page = useStore((s) => s.page)
  const Page = PAGES[page] ?? Overview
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
    <div className="shell soft-on">
      <Nav />
      <main className="main soft-stage">
        <div className={`main-inner soft-panel ${page === 'new' ? 'full' : ''}`}>
          <ErrorBoundary key={page} scope="page" onHome={() => useStore.getState().setPage('overview')}>
            <Page key={fmt} />
          </ErrorBoundary>
        </div>
      </main>
      <Assistant hidden={page === 'new'} />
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
