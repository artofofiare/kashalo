import { useEffect } from 'react'
import { useStore } from './lib/store'
import { useChat } from './ai/chat'
import { Nav } from './components/Nav'
import { Assistant } from './components/Assistant'
import { Toast } from './components/Toast'
import { New } from './pages/New'
import { Overview } from './pages/Overview'
import { Accounts } from './pages/Accounts'
import { Ledger } from './pages/Ledger'
import { Balance } from './pages/Balance'
import { Note } from './pages/Note'
import { Statements } from './pages/Statements'
import { Settings } from './pages/Settings'

const PAGES = {
  new: New,
  overview: Overview,
  accounts: Accounts,
  ledger: Ledger,
  balance: Balance,
  note: Note,
  statements: Statements,
  settings: Settings,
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
  const soft = useStore((s) => s.page === 'overview' && s.homeLook === 'soft')
  const Page = PAGES[page] ?? Overview

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && (e.key === 'k' || e.key === 'j')) {
        e.preventDefault()
        const chat = useChat.getState()
        const store = useStore.getState()
        if (e.key === 'j') {
          if (store.page === 'new') {
            chat.setOpen(true)
            store.setPage(store.lastPage)
          } else chat.toggle()
        } else {
          store.setPage('new')
          setTimeout(() => document.getElementById('kash-input')?.focus(), 30)
        }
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

  return (
    <div className={`shell ${soft ? 'soft-on' : ''}`}>
      <Nav />
      <main className={`main ${soft ? 'soft-stage' : ''}`}>
        <div className={`main-inner ${page === 'new' ? 'full' : ''} ${soft ? 'soft-panel' : ''}`}>
          <Page />
        </div>
      </main>
      {page !== 'new' && <Assistant />}
      <Toast />
    </div>
  )
}
