import { useState } from 'react'
import { Bell, CalendarClock, Check, ChevronRight, CloudUpload, FileSearch, Gift, Home, Landmark, LogIn, LogOut, MessagesSquare, Moon, Menu, NotebookPen, Percent, Scale, Settings, Sheet as SheetIcon, Sun, UserPen, UserRound, Users, Wallet } from 'lucide-react'
import { useStore } from '../lib/store'
import { useChat } from '../ai/chat'
import { useAuth } from '../lib/auth'
import { signOut } from '../lib/accountData'
import { openLoans } from '../lib/finance'
import { openShares } from '../lib/plan'
import { dueWithin } from '../lib/bills'
import { DISPLAY_CURRENCIES } from '../lib/format'
import { useShellUI, useViewport } from '../lib/viewport'
import { smoothly } from '../lib/transition'
import { BrandIcon } from './Brand'
import { Sheet } from './Sheet'
import { InviteSheet } from './Invite'
import { initials } from './Account'
import { useWaitingNotifications } from './HomeTop'
import type { Page } from '../lib/types'

const IN_MORE: Page[] = ['accounts', 'contacts', 'bills', 'ledger', 'note', 'statements', 'bank', 'chats', 'notifications', 'settings', 'profile']

/**
 * Phones: a floating tab bar with the four places people go most, Kash in the middle, and
 * everything else one tap away under More.
 */
export function TabBar() {
  const s = useStore()
  const sheet = useChat((c) => c.sheet)
  const more = useShellUI((u) => u.more)
  const setMore = useShellUI((u) => u.setMore)
  const loans = openLoans(s.loans).length
  const todo = openShares(s.incomes).length
  const { waiting } = useWaitingNotifications()
  const moreCount = waiting.filter((w) => w.to !== 'balance' && w.to !== 'plan').reduce((x, w) => x + w.count, 0)
  const at = (p: Page) => !sheet && !more && s.page === p
  const go = (p: Page) => { setMore(false); useChat.getState().setOpen(false); s.setPage(p) }

  const tab = (p: Page, label: string, Icon: typeof Home, count = 0) => (
    <button className={`tab ${at(p) ? 'on' : ''}`} onClick={() => go(p)} aria-current={at(p) ? 'page' : undefined}>
      <span className="tab-ic"><Icon size={20} strokeWidth={1.7} />{count > 0 && <span className="tab-count">{count > 9 ? '9+' : count}</span>}</span>
      <span className="tab-label">{label}</span>
    </button>
  )

  return (
    <nav className="tabbar" aria-label="Main">
      {tab('overview', 'Home', Home)}
      {tab('plan', 'Plan', Percent, todo)}
      <button
        className={`tab tab-kash ${sheet ? 'on' : ''}`}
        aria-label={sheet ? 'Close Kash' : 'Ask Kash'}
        aria-pressed={sheet}
        onClick={() => { setMore(false); smoothly(() => useChat.getState().setOpen(!sheet)); if (!sheet) setTimeout(() => document.getElementById('kash-input')?.focus({ preventScroll: true }), 340) }}
      >
        <span className="tab-ic"><BrandIcon size={22} /></span>
        <span className="tab-label">Kash</span>
      </button>
      {tab('balance', 'Balance', Scale, loans)}
      <button className={`tab ${more || (!sheet && IN_MORE.includes(s.page)) ? 'on' : ''}`} onClick={() => { useChat.getState().setOpen(false); setMore(!more) }} aria-expanded={more}>
        <span className="tab-ic"><Menu size={20} strokeWidth={1.7} />{moreCount > 0 && <span className="tab-dot" />}</span>
        <span className="tab-label">More</span>
      </button>
      {more && <MoreSheet onClose={() => setMore(false)} />}
    </nav>
  )
}

/** Everything that isn't on the tab bar: pages, then you (account, currency, theme). */
function MoreSheet({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const a = useAuth()
  const session = a.session
  const p = s.profile
  const [inviting, setInviting] = useState(false)
  const dark = s.theme === 'dark' || (s.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const { waiting } = useWaitingNotifications()
  const notes = waiting.reduce((x, w) => x + w.count, 0)
  const flags = s.statement?.flags.filter((f) => f.proposal && !f.handled).length ?? 0
  const go = (page: Page) => { onClose(); s.setPage(page) }

  const item = (page: Page, label: string, Icon: typeof Home, count = 0) => (
    <button key={page} className={`more-item ${s.page === page ? 'on' : ''}`} onClick={() => go(page)}>
      <span className="more-ic"><Icon size={18} strokeWidth={1.6} /></span>
      <span className="more-label">{label}</span>
      {count > 0 && <span className="count">{count}</span>}
    </button>
  )

  if (inviting) return <InviteSheet onClose={() => { setInviting(false); onClose() }} />

  return (
    <Sheet title="More" onClose={onClose}>
      <button className="more-me" onClick={() => go('profile')}>
        <span className="avatar">{p?.avatar ? <img src={p.avatar} alt="" /> : p ? initials(p) : <UserRound size={18} strokeWidth={1.6} />}</span>
        <span className="more-me-text">
          <b>{p ? `${p.firstName} ${p.lastName}`.trim() : session?.name ?? 'Guest'}</b>
          <span>{session ? session.email : 'Saved on this device only'}</span>
        </span>
        <ChevronRight size={16} className="faint" />
      </button>
      {!session && (
        <div className="more-save">
          <button className="btn primary" onClick={() => { onClose(); a.open('signup') }}><CloudUpload size={15} strokeWidth={1.6} /> Save your data</button>
          <button className="btn" onClick={() => { onClose(); a.open('login') }}><LogIn size={15} strokeWidth={1.6} /> Log in</button>
        </div>
      )}

      <div className="more-label-row">Money</div>
      <div className="more-grid">
        {item('accounts', 'Accounts', Wallet)}
        {item('contacts', 'Contacts', Users)}
        {item('bills', 'Bills', CalendarClock, dueWithin(s.bills, 3).length)}
        {item('notifications', 'Notifications', Bell, notes)}
      </div>

      <div className="more-label-row">Inputs</div>
      <div className="more-grid">
        {item('ledger', 'Ledger', SheetIcon)}
        {item('note', 'Shared note', NotebookPen)}
        {item('statements', 'Statements', FileSearch, flags)}
        {item('bank', 'Connect bank', Landmark, s.bankReview.length)}
      </div>

      <div className="more-label-row">You</div>
      <div className="more-list">
        {item('chats', 'Chats with Kash', MessagesSquare)}
        {item('settings', 'Settings', Settings)}
        {item('profile', 'Profile', UserPen)}
        <button className="more-item" onClick={() => setInviting(true)}><span className="more-ic"><Gift size={18} strokeWidth={1.6} /></span><span className="more-label">Invite friends</span></button>
        <button className="more-item" onClick={() => s.setTheme(dark ? 'light' : 'dark')}>
          <span className="more-ic">{dark ? <Sun size={18} strokeWidth={1.6} /> : <Moon size={18} strokeWidth={1.6} />}</span>
          <span className="more-label">{dark ? 'Light mode' : 'Dark mode'}</span>
        </button>
      </div>

      <div className="more-label-row">Show amounts in</div>
      <div className="cur-switch" role="radiogroup" aria-label="Show amounts in">
        {DISPLAY_CURRENCIES.map((c) => {
          const on = (s.displayCurrency || s.currency) === c.code
          return (
            <button key={c.code} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => s.setDisplayCurrency(c.code)}>
              <span className="flag" aria-hidden>{c.flag}</span>{c.code}{on && <Check size={12} />}
            </button>
          )
        })}
      </div>

      {session && (
        <button className="more-item more-out" onClick={async () => { onClose(); await signOut(); useStore.getState().notify('Logged out. Log back in any time to pick up where you left off.') }}>
          <span className="more-ic"><LogOut size={18} strokeWidth={1.6} /></span><span className="more-label">Log out</span>
        </button>
      )}
    </Sheet>
  )
}

/** Phones show the tab bar; tablets close the sidebar overlay whenever the page changes. */
export function MobileShell() {
  const vp = useViewport()
  if (vp !== 'phone') return null
  return <TabBar />
}
