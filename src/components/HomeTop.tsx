import { useMemo, useState } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { ArrowRight, Bell, TrendingUp, Landmark, CalendarClock, FileSearch, Gauge, NotebookPen, Scale, Search, Wallet, Receipt, LayoutGrid, Users } from 'lucide-react'
import { labelOf, noteOptions, useStore } from '../lib/store'
import { useChat } from '../ai/chat'
import { openLoans, outstanding } from '../lib/finance'
import { parseNote } from '../lib/noteParser'
import { dueLabel, toRemind } from '../lib/bills'
import { limitStatus } from '../lib/goals'
import { unusualSpending } from '../lib/insights'
import { money, prettyDate } from '../lib/format'
import { usePopover } from './usePopover'
import { BrandIcon } from './Brand'
import { useViewport } from '../lib/viewport'
import type { Page } from '../lib/types'

const PAGES: { id: Page; label: string; words: string }[] = [
  { id: 'overview', label: 'Home', words: 'home overview dashboard net worth' },
  { id: 'accounts', label: 'Accounts', words: 'accounts banks wallets' },
  { id: 'contacts', label: 'Contacts', words: 'contacts people customers payees who' },
  { id: 'ledger', label: 'Ledger', words: 'ledger spreadsheet transactions spending' },
  { id: 'balance', label: 'Balance', words: 'balance loans transfers owe' },
  { id: 'note', label: 'Shared note', words: 'shared note to-dos' },
  { id: 'statements', label: 'Statements', words: 'statements csv import' },
  { id: 'bank', label: 'Connect bank', words: 'bank alerts sms email connect sync mono plaid' },
  { id: 'settings', label: 'Settings', words: 'settings model assistant currency theme backup' },
]

type Hit = { key: string; icon: typeof Wallet; title: string; sub: string; go: () => void }

/** Home's search: accounts, transactions and pages as you type. Enter with no match asks Kash. */
export function SearchBox() {
  const s = useStore()
  const pop = usePopover()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const term = q.trim().toLowerCase()

  const hits = useMemo<Hit[]>(() => {
    if (!term) return []
    const has = (...xs: (string | undefined)[]) => xs.some((x) => x?.toLowerCase().includes(term))
    const name = (id: string) => s.accounts.find((a) => a.id === id)?.name ?? ''
    const done = () => { setQ(''); pop.setOpen(false) }
    const accounts = s.accounts.filter((a) => !a.archived && has(a.name, a.institution, a.purpose)).slice(0, 4).map((a) => ({
      key: a.id, icon: Wallet, title: labelOf(s, a.id), sub: [a.institution, a.purpose].filter(Boolean).join(' · '),
      go: () => { done(); s.setPage('accounts') },
    }))
    const people = s.contacts.filter((c) => has(c.name, c.email, c.phone)).slice(0, 3).map((c) => ({
      key: c.id, icon: Users, title: c.name, sub: [c.kind, c.email ?? c.phone].filter(Boolean).join(' · '),
      go: () => { done(); s.setLedgerQuery(c.name); s.setPage('ledger') },
    }))
    const txs = [...s.transactions].filter((t) => has(t.description, t.category, s.contacts.find((c) => c.id === t.contactId)?.name)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map((t) => ({
      key: t.id, icon: Receipt, title: t.description, sub: `${prettyDate(t.date)} · ${name(t.accountId)} · ${money(t.amount)}`,
      go: () => { done(); s.setLedgerQuery(t.description); s.setPage('ledger') },
    }))
    const pages = PAGES.filter((p) => has(p.label, p.words)).slice(0, 3).map((p) => ({
      key: p.id, icon: LayoutGrid, title: p.label, sub: 'Page', go: () => { done(); s.setPage(p.id) },
    }))
    return [...pages, ...accounts, ...people, ...txs]
  }, [term, s, pop])

  const ask = () => {
    const text = q.trim()
    if (!text) return
    setQ('')
    pop.setOpen(false)
    useChat.getState().newChat()
    s.setPage('new')
    useChat.getState().send(text)
  }

  return (
    <div className="search-box" ref={pop.ref}>
      <label className="search-field">
        <Search size={15} strokeWidth={1.7} />
        <input
          value={q}
          placeholder={useViewport() === 'phone' ? 'Search' : 'Search accounts, transactions, pages…'}
          aria-label="Search"
          onChange={(e) => { setQ(e.target.value); setSel(0); pop.setOpen(true) }}
          onFocus={() => q && pop.setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => Math.min(i + 1, hits.length)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(i - 1, 0)) }
            if (e.key === 'Enter') { e.preventDefault(); if (hits[sel]) hits[sel].go(); else ask() }
          }}
        />
      </label>
      {pop.open && term && (
        <div className="menu search-menu" role="listbox">
          {hits.map((h, i) => (
            <button key={h.key} role="option" aria-selected={i === sel} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={h.go}>
              <h.icon size={15} strokeWidth={1.6} />
              <span className="menu-text"><span className="t">{h.title}</span><span className="s">{h.sub}</span></span>
            </button>
          ))}
          <button className={`ask ${sel === hits.length ? 'on' : ''}`} onMouseEnter={() => setSel(hits.length)} onClick={ask}>
            <BrandIcon size={16} />
            <span className="menu-text"><span className="t">Ask Kash “{q.trim()}”</span><span className="s">{hits.length ? 'Opens a new chat' : 'No matches. Press Enter to ask Kash'}</span></span>
          </button>
        </div>
      )}
    </div>
  )
}

export type Notice = { key: string; icon: typeof Bell; title: string; sub: string; to: Page; count: number; group: 'money' | 'bills' | 'inputs' }

/** Notices the person cleared. Stored with their title, so a notice comes back once it changes. */
export const useCleared = create<{ cleared: Record<string, string>; clear: (n: Notice[]) => void; restore: (keys?: string[]) => void }>()(
  persist(
    (set) => ({
      cleared: {},
      clear: (ns) => set((s) => ({ cleared: { ...s.cleared, ...Object.fromEntries(ns.map((n) => [n.key, n.title])) } })),
      restore: (keys) => set((s) => (keys ? { cleared: Object.fromEntries(Object.entries(s.cleared).filter(([k]) => !keys.includes(k))) } : { cleared: {} })),
    }),
    { name: 'kashalo:notices:v1' },
  ),
)

/** The notices still waiting: everything except what was cleared and hasn't changed since. */
export function useWaitingNotifications() {
  const all = useNotifications()
  const cleared = useCleared((c) => c.cleared)
  return { all, waiting: all.filter((n) => cleared[n.key] !== n.title), cleared: all.filter((n) => cleared[n.key] === n.title) }
}

/** Things waiting on you: loans to balance, new shared-note lines and statement flags. */
export function useNotifications(): Notice[] {
  const s = useStore()
  const open = openLoans(s.loans)
  const owed = open.reduce((x, l) => x + outstanding(l), 0)
  const lines = parseNote(s.note.text, s.accounts, noteOptions(s)).filter((e) => e.kind !== 'unclear' && !s.note.imported.includes(e.fingerprint)).length
  const flags = s.statement?.flags.filter((f) => f.proposal && !f.handled).length ?? 0
  const items: Notice[] = []
  if (open.length) items.push({ key: 'loans', icon: Scale, title: `${open.length} open loan${open.length === 1 ? '' : 's'} to balance`, sub: `${money(owed)} to send back between accounts`, to: 'balance', count: open.length, group: 'money' })
  if (lines) items.push({ key: 'note', icon: NotebookPen, title: `${lines} new line${lines === 1 ? '' : 's'} in your shared note`, sub: 'Queue them on Balance', to: 'note', count: lines, group: 'inputs' })
  const tight = s.limits.map((l) => ({ l, st: limitStatus(l, s.transactions, s.plan) })).filter((x) => x.st.level !== 'ok')
  if (tight.length) {
    const over = tight.filter((x) => x.st.level === 'over')
    items.push({ key: 'limits', icon: Gauge, title: over.length ? `${over.map((x) => x.l.category).join(', ')} over this month’s limit` : `${tight.map((x) => x.l.category).join(', ')} at ${Math.round(tight[0].st.pct)}% of the limit`, sub: 'See limits on the Plan page', to: 'plan', count: tight.length, group: 'bills' })
  }
  const odd = unusualSpending(s.transactions)
  if (odd.length) items.push({ key: 'unusual', icon: TrendingUp, title: odd.slice(0, 2).map((u) => `${u.category} +${Math.round(u.change)}%`).join(', ') + ' vs usual', sub: `${money(odd[0].thisMonth, { cents: false })} on ${odd[0].category} so far this month`, to: 'ledger', count: odd.length, group: 'money' })
  const remind = toRemind(s.bills)
  if (remind.length) {
    const first = remind[0]
    items.push({ key: 'bills', icon: CalendarClock, title: remind.length === 1 ? `${first.bill.name} is due ${dueLabel(first.due).text.toLowerCase()}` : `${remind.length} bills due soon`, sub: `${money(remind.reduce((x, r) => x + r.bill.amount, 0))} to cover`, to: 'bills', count: remind.length, group: 'bills' })
  }
  if (s.bankReview.length) items.push({ key: 'bank', icon: Landmark, title: `${s.bankReview.length} bank transaction${s.bankReview.length === 1 ? '' : 's'} to review`, sub: 'From your bank alerts', to: 'bank', count: s.bankReview.length, group: 'inputs' })
  if (flags) items.push({ key: 'flags', icon: FileSearch, title: `${flags} statement line${flags === 1 ? '' : 's'} to check`, sub: 'Spotted where balancing is needed', to: 'statements', count: flags, group: 'inputs' })
  return items
}

export function NotificationBell() {
  const { waiting: items } = useWaitingNotifications()
  const setPage = useStore((s) => s.setPage)
  const pop = usePopover()
  const total = items.reduce((x, i) => x + i.count, 0)
  return (
    <div className="bell" ref={pop.ref}>
      <button className={`bell-btn ${pop.open ? 'on' : ''}`} aria-label={total ? `Notifications, ${total} waiting` : 'Notifications'} aria-haspopup="menu" aria-expanded={pop.open} onClick={() => pop.setOpen(!pop.open)}>
        <Bell size={17} strokeWidth={1.6} />
        {total > 0 && <span className="bell-dot" />}
      </button>
      {pop.open && (
        <div className="menu bell-menu" role="menu">
          <div className="menu-head"><div className="acct-name">Notifications</div></div>
          {items.length === 0 ? (
            <div className="menu-empty">Nothing waiting. Every account is square.</div>
          ) : (
            items.slice(0, 4).map((n) => (
              <button key={n.key} role="menuitem" onClick={() => { pop.setOpen(false); setPage(n.to) }}>
                <n.icon size={15} strokeWidth={1.6} />
                <span className="menu-text"><span className="t">{n.title}</span><span className="s">{n.sub}</span></span>
                <ArrowRight size={14} className="faint" />
              </button>
            ))
          )}
          <button role="menuitem" className="menu-more" onClick={() => { pop.setOpen(false); setPage('notifications') }}>
            {items.length > 4 ? `Show ${items.length - 4} more` : 'Show more'} <ArrowRight size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
