import { useState } from 'react'
import { Home, Wallet, Sheet, Scale, NotebookPen, FileSearch, Plus, PanelRight, ChevronDown, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { useChat } from '../ai/chat'
import { openLoans } from '../lib/finance'
import { parseNote } from '../lib/noteParser'
import { AccountButton } from './Account'
import { smoothly } from '../lib/transition'
import type { Page } from '../lib/types'

function Recents() {
  const chats = useChat((c) => c.chats)
  const currentId = useChat((c) => c.currentId)
  const page = useStore((s) => s.page)
  const setPage = useStore((s) => s.setPage)
  const [shown, setShown] = useState(true)
  const [all, setAll] = useState(false)
  const list = all ? chats : chats.slice(0, 8)
  return (
    <>
      <button className="nav-section recents-head" onClick={() => setShown(!shown)} aria-expanded={shown}>
        Recents <ChevronDown size={11} style={{ transform: shown ? 'none' : 'rotate(-90deg)' }} />
      </button>
      {shown && (
        <div className="recents">
          {chats.length === 0 && <div className="recents-empty">No chats yet</div>}
          {list.map((c) => (
            <div key={c.id} className={`recent ${page === 'new' && c.id === currentId ? 'active' : ''}`}>
              <button className="recent-open" title={c.title} onClick={() => smoothly(() => { useChat.getState().openChat(c.id); setPage('new') })}>
                <span>{c.title}</span>
              </button>
              <button className="recent-x" aria-label={`Delete chat “${c.title}”`} title="Delete chat" onClick={() => useChat.getState().deleteChat(c.id)}>
                <X size={12} />
              </button>
            </div>
          ))}
          {chats.length > 8 && (
            <button className="recents-more" onClick={() => setAll(!all)}>{all ? 'Show less' : 'View all'}</button>
          )}
        </div>
      )}
    </>
  )
}

export function Nav() {
  const s = useStore()
  const chatOpen = useChat((c) => c.open)
  const toggleChat = useChat((c) => c.toggle)
  const fresh = useChat((c) => c.messages.length === 0)
  const open = openLoans(s.loans).length
  const newNote = parseNote(s.note.text, s.accounts).filter((e) => e.kind !== 'unclear' && !s.note.imported.includes(e.fingerprint)).length
  const flags = s.statement?.flags.filter((f) => f.proposal && !f.handled).length ?? 0

  const items: { id: Page; label: string; icon: typeof Wallet; count?: number }[] = [
    { id: 'overview', label: 'Home', icon: Home },
    { id: 'accounts', label: 'Accounts', icon: Wallet },
    { id: 'ledger', label: 'Ledger', icon: Sheet },
    { id: 'balance', label: 'Balance', icon: Scale, count: open },
  ]
  const inputs: typeof items = [
    { id: 'note', label: 'Shared note', icon: NotebookPen, count: newNote },
    { id: 'statements', label: 'Statements', icon: FileSearch, count: flags },
  ]

  const renderItem = (it: (typeof items)[number]) => (
    <button key={it.id} className={`nav-item ${s.page === it.id ? 'active' : ''}`} onClick={() => s.setPage(it.id)} title={it.label} aria-current={s.page === it.id ? 'page' : undefined}>
      <it.icon size={15} strokeWidth={1.6} />
      {it.label}
      {!!it.count && <span className="count">{it.count}</span>}
    </button>
  )

  return (
    <nav className="nav">
      <div className="brand">
        <div className="brand-mark">K</div>
        <div className="brand-name">Kashalo</div>
        <span className="spacer" />
        {s.page !== 'new' && (
          <button className={`icon-btn ${chatOpen ? 'on' : ''}`} aria-label={chatOpen ? 'Hide Kash panel' : 'Show Kash panel'} title="Kash side panel (⌘J)" onClick={() => smoothly(toggleChat)}>
            <PanelRight size={16} strokeWidth={1.6} />
          </button>
        )}
      </div>
      <button
        className={`nav-new ${s.page === 'new' && fresh ? 'active' : ''}`}
        onClick={() => { smoothly(() => { useChat.getState().newChat(); s.setPage('new') }); setTimeout(() => document.getElementById('kash-input')?.focus(), 30) }}
        title="New chat with Kash, full screen (⌘K)"
      >
        <Plus size={15} strokeWidth={1.6} />
        New
        <span className="spacer" />
        <span className="kbd">⌘K</span>
      </button>
      <div className="nav-scroll">
        <div className="nav-section" style={{ paddingTop: 4 }}>Track</div>
        {items.map(renderItem)}
        <div className="nav-section">Inputs</div>
        {inputs.map(renderItem)}
        <Recents />
      </div>

      <div className="nav-foot">
        <AccountButton />
      </div>
    </nav>
  )
}
