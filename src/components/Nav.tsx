import { LayoutDashboard, Wallet, Sheet, Scale, NotebookPen, FileSearch, Settings, Moon, Sun, Sparkles } from 'lucide-react'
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
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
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
    <button key={it.id} className={`nav-item ${s.page === it.id ? 'active' : ''}`} onClick={() => s.setPage(it.id)}>
      <it.icon size={17} strokeWidth={1.8} />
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
      {items.map(renderItem)}
      <div className="nav-section">Inputs</div>
      {inputs.map(renderItem)}
      <div className="nav-section">You</div>
      {renderItem({ id: 'settings', label: 'Settings', icon: Settings })}
      <button className="nav-item" onClick={toggleChat}>
        <Sparkles size={17} strokeWidth={1.8} />
        {chatOpen ? 'Hide Kash' : 'Ask Kash'}
        <span className="spacer" />
        <span className="tiny" style={{ opacity: 0.6 }}>⌘J</span>
      </button>

      <div className="nav-foot">
        <div className="tiny" style={{ color: 'var(--nav-ink-2)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>Net worth</div>
        <div className="nw num">{money(netWorth(s), { cents: false })}</div>
        <div className="row" style={{ marginTop: 10 }}>
          <span className="tiny" style={{ color: 'var(--nav-ink-2)' }}>{s.accounts.filter((a) => !a.archived).length} accounts · {open} to balance</span>
          <span className="spacer" />
          <button className="icon-btn" style={{ color: 'var(--nav-ink-2)' }} aria-label="Toggle theme" onClick={() => s.setTheme(dark ? 'light' : 'dark')}>
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </div>
    </nav>
  )
}
