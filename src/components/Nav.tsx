import { Home, Wallet, Sheet, Scale, NotebookPen, FileSearch, Settings, Moon, Sun, Plus, PanelRight } from 'lucide-react'
import { useStore } from '../lib/store'
import { useChat } from '../ai/chat'
import { netWorth, openLoans } from '../lib/finance'
import { money } from '../lib/format'
import { parseNote } from '../lib/noteParser'
import type { Page } from '../lib/types'

export function Nav() {
  const s = useStore()
  const chatOpen = useChat((c) => c.open)
  const toggleChat = useChat((c) => c.toggle)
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
  const dark = s.theme === 'dark' || (s.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)

  const renderItem = (it: (typeof items)[number]) => (
    <button key={it.id} className={`nav-item ${s.page === it.id ? 'active' : ''}`} onClick={() => s.setPage(it.id)} aria-current={s.page === it.id ? 'page' : undefined}>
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
      </div>
      <button className={`nav-new ${s.page === 'new' ? 'active' : ''}`} onClick={() => s.setPage('new')} title="Talk to Kash full screen (⌘K)">
        <Plus size={15} strokeWidth={1.6} />
        New
        <span className="spacer" />
        <span className="kbd">⌘K</span>
      </button>
      <div className="nav-section" style={{ paddingTop: 4 }}>Track</div>
      {items.map(renderItem)}
      <div className="nav-section">Inputs</div>
      {inputs.map(renderItem)}

      <div className="nav-foot">
        <div className="nav-card">
          <div className="label">Net worth</div>
          <div className="nw num">{money(netWorth(s), { cents: false })}</div>
          <div className="tiny faint" style={{ marginTop: 2 }}>
            {s.accounts.filter((a) => !a.archived).length} accounts · {open} open loan{open === 1 ? '' : 's'}
          </div>
        </div>
        <div className="row" style={{ gap: 2 }}>
          <button className={`nav-item ${s.page === 'settings' ? 'active' : ''}`} style={{ flex: 1 }} onClick={() => s.setPage('settings')}>
            <Settings size={15} strokeWidth={1.6} /> Settings
          </button>
          {s.page !== 'new' && (
            <button className={`icon-btn ${chatOpen ? 'on' : ''}`} aria-label={chatOpen ? 'Hide Kash panel' : 'Show Kash panel'} title="Kash side panel (⌘J)" onClick={toggleChat}>
              <PanelRight size={15} strokeWidth={1.6} />
            </button>
          )}
          <button className="icon-btn" aria-label="Toggle theme" title="Light or dark" onClick={() => s.setTheme(dark ? 'light' : 'dark')}>
            {dark ? <Sun size={15} strokeWidth={1.6} /> : <Moon size={15} strokeWidth={1.6} />}
          </button>
        </div>
      </div>
    </nav>
  )
}
