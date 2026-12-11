import { PanelLeft, PanelRight } from 'lucide-react'
import { useStore } from '../lib/store'
import { useChat } from '../ai/chat'
import { smoothly } from '../lib/transition'
import { NotificationBell, SearchBox } from './HomeTop'
import type { Page } from '../lib/types'

const TITLE: Record<Page, string> = {
  new: 'New chat', overview: 'Home', plan: 'Plan', accounts: 'Accounts', contacts: 'Contacts', ledger: 'Ledger', balance: 'Balance',
  bills: 'Bills', note: 'Shared note', statements: 'Statements', bank: 'Connect bank', settings: 'Settings', profile: 'Profile',
}

/** The slim bar across the top of the main window: sidebar toggle, the page's name, search, alerts and Kash. */
export function TitleBar() {
  const page = useStore((s) => s.page)
  const collapsed = useStore((s) => s.navCollapsed)
  const toggleNav = useStore((s) => s.toggleNav)
  const chatOpen = useChat((c) => c.open)
  const full = page === 'new'
  return (
    <header className="obs-bar">
      <button className="obs-icon" title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (⌘\\)`} aria-label="Sidebar" aria-expanded={!collapsed} onClick={toggleNav}>
        <PanelLeft size={15} strokeWidth={1.7} />
      </button>
      <span className="obs-bar-title"><span key={page} className="swap-in">{TITLE[page]}</span></span>
      <span className="spacer" />
      {!full && <SearchBox />}
      {!full && <NotificationBell />}
      {!full && (
        <button className={`obs-icon ${chatOpen ? 'on' : ''}`} title={chatOpen ? 'Hide Kash (⌘J)' : 'Show Kash (⌘J)'} aria-label={chatOpen ? 'Hide Kash' : 'Show Kash'} aria-pressed={chatOpen}
          onClick={() => smoothly(() => useChat.getState().setOpen(!chatOpen))}>
          <PanelRight size={15} strokeWidth={1.7} />
        </button>
      )}
    </header>
  )
}
