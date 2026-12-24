import { useEffect, useState, type ReactNode } from 'react'
import { Home, Percent, Users, Wallet, Sheet, Scale, NotebookPen, FileSearch, Plus, PanelLeft, ChevronDown, X, Mic, CalendarClock, Landmark, Inbox } from 'lucide-react'
import { dueWithin } from '../lib/bills'
import { BrandIcon, BrandLogo } from './Brand'
import { useStore } from '../lib/store'
import { useChat } from '../ai/chat'
import { openLoans } from '../lib/finance'
import { openShares } from '../lib/plan'
import { AccountButton } from './Account'
import { useVoiceNote } from '../lib/speech'
import { appendNoteLine } from '../lib/noteParser'
import { todayISO } from '../lib/format'
import { smoothly } from '../lib/transition'
import type { Page } from '../lib/types'
import { useShellUI, useViewport } from '../lib/viewport'

/** Desktop keeps the saved sidebar choice; tablets show the rail and open the full sidebar over the page. */
function useRail() {
  const vp = useViewport()
  const saved = useStore((s) => s.navCollapsed)
  const toggleSaved = useStore((s) => s.toggleNav)
  const navOpen = useShellUI((u) => u.navOpen)
  const setNavOpen = useShellUI((u) => u.setNavOpen)
  if (vp === 'tablet') return { collapsed: !navOpen, toggle: () => setNavOpen(!navOpen), overlay: navOpen }
  return { collapsed: saved, toggle: toggleSaved, overlay: false }
}

function Recents() {
  const chats = useChat((c) => c.chats)
  const currentId = useChat((c) => c.currentId)
  const page = useStore((s) => s.page)
  const setPage = useStore((s) => s.setPage)
  const [shown, setShown] = useState(true)
  const list = chats.slice(0, 8)
  return (
    <>
      <div className="recents-top">
        <button className="nav-section recents-head" onClick={() => setShown(!shown)} aria-expanded={shown}>
          Recents <ChevronDown size={11} style={{ transform: shown ? 'none' : 'rotate(-90deg)' }} />
        </button>
        <button className={`recents-all ${page === 'chats' ? 'on' : ''}`} onClick={() => setPage('chats')} title="All chats: search, open or delete">All chats</button>
      </div>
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
            <button className="recents-more" onClick={() => setPage('chats')}>View all {chats.length}</button>
          )}
        </div>
      )}
    </>
  )
}

/** Mic beside "Shared note": speak a money move and it lands in the note as a dated line. */
function VoiceNoteButton() {
  const voice = useVoiceNote((text) => {
    const st = useStore.getState()
    st.checkpoint()
    st.setNoteText(appendNoteLine(st.note.text, text, todayISO()))
    st.notify(`Added to your shared note: “${text.length > 40 ? text.slice(0, 39) + '…' : text}”`, true)
  })
  if (!voice.supported) {
    return (
      <span className="nav-mic off" title="Voice notes need a browser with speech recognition, like Chrome, Edge or Safari" aria-hidden>
        <Mic size={14} strokeWidth={1.6} />
      </span>
    )
  }
  return (
    <button
      className={`nav-mic ${voice.on ? 'on' : ''}`}
      onClick={voice.toggle}
      aria-pressed={voice.on}
      aria-label={voice.on ? 'Stop and save voice note' : 'Record a voice note'}
      title={voice.on ? (voice.text ? `“${voice.text}” · click to save` : 'Listening… click to save') : 'Record a voice note'}
    >
      <Mic size={14} strokeWidth={1.7} />
    </button>
  )
}

type NavItem = { id: Page; label: string; icon: typeof Wallet; count?: number }

/** Ledger, with the ways money comes in (note, statements, bank) folded under it. */
/** "Inputs": the ledger and every way money gets into it. The whole row opens and closes the group. */
function InputsGroup({ items, renderItem }: { items: NavItem[]; renderItem: (it: NavItem) => ReactNode }) {
  const page = useStore((s) => s.page)
  const { collapsed } = useRail()
  const setPage = useStore((s) => s.setPage)
  const childActive = items.some((i) => i.id === page)
  const [open, setOpen] = useState(childActive)
  const [fly, setFly] = useState<number | null>(null)
  useEffect(() => { if (childActive) setOpen(true) }, [childActive, page])
  const waiting = items.reduce((x, i) => x + (i.count ?? 0), 0)
  return (
    <div
      className={`nav-group ${open ? 'open' : ''}`}
      onMouseEnter={(e) => collapsed && setFly(e.currentTarget.getBoundingClientRect().top)}
      onMouseLeave={() => setFly(null)}
    >
      <button className={`nav-item nav-group-head ${collapsed && childActive ? 'active' : ''}`} aria-expanded={open} title="Inputs" onClick={(e) => collapsed ? setFly(e.currentTarget.getBoundingClientRect().top) : setOpen(!open)}>
        <Inbox size={15} strokeWidth={1.6} />
        <span className="nav-label">Inputs</span>
        {!open && !!waiting && <span className="count">{waiting}</span>}
        <ChevronDown size={13} className="nav-chev" style={{ transform: open ? 'none' : 'rotate(-90deg)' }} />
      </button>
      {open && !collapsed && <div className="nav-sub">{items.map(renderItem)}</div>}
      {collapsed && fly !== null && (
        <div className="nav-fly" style={{ top: fly }} role="menu">
          <div className="nav-fly-head">Inputs</div>
          {items.map((it) => (
            <button key={it.id} role="menuitem" className={`nav-fly-item ${page === it.id ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); setFly(null); setPage(it.id) }}>
              <it.icon size={14} strokeWidth={1.6} /> {it.label}{!!it.count && <span className="count">{it.count}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Nav() {
  const s = useStore()
  const rail = useRail()
  const setNavOpen = useShellUI((u) => u.setNavOpen)
  useEffect(() => { setNavOpen(false) }, [s.page, setNavOpen])
  const fresh = useChat((c) => c.messages.length === 0)
  const open = openLoans(s.loans).length
  const todo = openShares(s.incomes).length
  const flags = s.statement?.flags.filter((f) => f.proposal && !f.handled).length ?? 0

  const items: NavItem[] = [
    { id: 'overview', label: 'Home', icon: Home },
    { id: 'plan', label: 'Plan', icon: Percent, count: todo },
    { id: 'accounts', label: 'Accounts', icon: Wallet },
    { id: 'contacts', label: 'Contacts', icon: Users },
    { id: 'balance', label: 'Balance', icon: Scale, count: open },
    { id: 'bills', label: 'Bills', icon: CalendarClock, count: dueWithin(s.bills, 3).length },
  ]
  const inputs: typeof items = [
    { id: 'ledger', label: 'Ledger', icon: Sheet },
    { id: 'note', label: 'Shared note', icon: NotebookPen },
    { id: 'statements', label: 'Statements', icon: FileSearch, count: flags },
    { id: 'bank', label: 'Connect bank', icon: Landmark, count: s.bankReview.length },
  ]

  const renderItem = (it: (typeof items)[number]) =>
    it.id === 'note' ? (
      <div key={it.id} className="nav-row">
        {button(it)}
        <VoiceNoteButton />
      </div>
    ) : (
      button(it)
    )
  const button = (it: (typeof items)[number]) => (
    <button key={it.id} className={`nav-item ${s.page === it.id ? 'active' : ''}`} onClick={() => s.setPage(it.id)} title={it.label} aria-current={s.page === it.id ? 'page' : undefined}>
      <it.icon size={15} strokeWidth={1.6} />
      <span className="nav-label">{it.label}</span>
      {!!it.count && <span className="count">{it.count}</span>}
    </button>
  )

  return (
    <>
    {rail.overlay && <div className="nav-scrim" onClick={rail.toggle} aria-hidden />}
    <nav
      className={`nav ${rail.collapsed ? 'collapsed' : ''} ${rail.overlay ? 'overlay' : ''}`}
      title={rail.collapsed ? 'Open sidebar' : undefined}
      onClick={(e) => {
        // On the slim rail, a click anywhere that isn't a button opens the sidebar.
        if (rail.collapsed && !(e.target as HTMLElement).closest('button, a, input, [role="menu"]')) rail.toggle()
      }}
    >
      <div className="brand">
        <button type="button" className="brand-mark" aria-label={rail.collapsed ? 'Open sidebar' : 'Kashalo, go to Home'} onClick={() => (rail.collapsed ? rail.toggle() : s.setPage('overview'))}><BrandIcon size={24} /></button>
        <button type="button" className="brand-name" aria-label="Kashalo, go to Home" onClick={() => s.setPage('overview')}><BrandLogo height={24} /></button>
        <span className="spacer" />
        <button className="icon-btn nav-toggle" aria-label={rail.collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={`${rail.collapsed ? 'Expand' : 'Collapse'} sidebar (⌘\\)`} onClick={rail.toggle}
          tabIndex={rail.collapsed ? -1 : 0}>
          <PanelLeft size={16} strokeWidth={1.6} />
        </button>
      </div>
      <button
        className={`nav-new ${s.page === 'new' && fresh ? 'active' : ''}`}
        onClick={() => { smoothly(() => { useChat.getState().newChat(); s.setPage('new') }); setTimeout(() => document.getElementById('kash-input')?.focus(), 30) }}
        title="New chat with Kash, full screen (⌘K)"
      >
        <Plus size={15} strokeWidth={1.6} />
        <span className="nav-label">New</span>
        <span className="spacer" />
        <span className="kbd">⌘K</span>
      </button>
      <div className="nav-scroll">
        <div className="nav-section" style={{ paddingTop: 4 }}>Track</div>
        {items.slice(0, 4).map(renderItem)}
        <InputsGroup items={inputs} renderItem={renderItem} />
        {items.slice(4).map(renderItem)}
        <Recents />
      </div>

      <div className="nav-foot">
        <AccountButton />
      </div>
    </nav>
    </>
  )
}
