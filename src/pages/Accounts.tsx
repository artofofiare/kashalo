import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Wallet, Scale, PiggyBank, Landmark } from 'lucide-react'
import { KpiRow, Leaders, type Kpi } from '../components/obsidian'
import { netWorthSeries, openLoans } from '../lib/finance'
import { Plus, MoreHorizontal, ChevronDown, Pencil, Archive, ArrowRight, GripVertical, StickyNote } from 'lucide-react'
import { byPlan, useStore } from '../lib/store'
import { bucketColor, bucketOfAccount, bucketSummary, guessBucket, moveImpact, type BucketSummary, type MoveImpact } from '../lib/plan'
import { balances, loanPositions } from '../lib/finance'
import { money, moneyIn, rateBetween } from '../lib/format'
import { bankOfAccount, colourSlotFor, kindForBank, type Bank } from '../lib/banks'
import { PageHeader } from '../components/PageHeader'
import { Modal, ViewToggle, useView } from '../components/ui'
import { AmountInput, Field, FieldRow, FormFooter, NotesInput, useMoneyField } from '../components/forms'
import { AccountLogo, BankSelect } from '../components/BankLogo'
import { usePopover } from '../components/usePopover'
import type { Account, AccountKind } from '../lib/types'

const KIND_LABEL: Record<AccountKind, string> = {
  checking: 'Current',
  savings: 'Savings',
  wallet: 'Wallet',
  investment: 'Investing',
  credit: 'Credit card',
  cash: 'Cash',
}

const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------------- Form: bank first, then only what's needed ---------------- */

function AccountForm({ initial, onDone }: { initial?: Account; onDone: () => void }) {
  const s = useStore()
  const [a, setA] = useState<Omit<Account, 'id'>>(
    initial ?? { name: '', institution: '', kind: 'checking', purpose: '', categories: [], openingBalance: 0, aliases: [], colorSlot: (s.accounts.length % 6) + 1 },
  )
  const up = (p: Partial<Account>) => setA((x) => ({ ...x, ...p }))
  // Opening balance is typed in the account's own currency and stored in the main one.
  const cur0 = initial?.currency && initial.currency !== s.currency ? initial.currency : undefined
  const m = useMoneyField(cur0
    ? { original: { amount: +(initial!.openingBalance * rateBetween(s.rates, s.currency, cur0)).toFixed(2), currency: cur0, rate: rateBetween(s.rates, s.currency, cur0) } }
    : { amount: initial?.openingBalance || undefined })
  const [named, setNamed] = useState(!!initial)
  const [noteOpen, setNoteOpen] = useState(!!initial?.purpose)
  const bankId = a.bankId ?? (initial ? bankOfAccount(initial, s.banks)?.id : undefined)
  const [bucketId, setBucketId] = useState<string | null>(() => (initial ? bucketOfAccount(s.plan, initial.id)?.id ?? null : null))
  const guess = s.plan ? guessBucket(s.plan.buckets, { ...a, id: '' } as Account) : undefined
  const chosen = bucketId ?? guess?.id

  const onBank = (bk: Bank) =>
    setA((x) => ({
      ...x,
      bankId: bk.id,
      institution: bk.name,
      kind: initial ? x.kind : kindForBank(bk),
      colorSlot: colourSlotFor(bk.color),
      name: named ? x.name : bk.kind === 'cash' ? 'Cash' : `${bk.name} account`,
    }))
  const onBankPicked = (bk: Bank) => {
    onBank(bk)
    // A Nigerian bank usually holds naira: suggest it while nothing is typed yet.
    if (!initial && !m.amount && bk.group === 'Nigeria') m.setCurrency('NGN')
  }

  const save = () => {
    if (!a.name.trim()) return
    const clean = { ...a, name: a.name.trim(), last4: a.last4?.trim() || undefined, openingBalance: +(m.inMain || 0), currency: m.currency !== s.currency ? m.currency : undefined }
    if (initial) {
      s.checkpoint()
      s.updateAccount(initial.id, clean)
      if (chosen && chosen !== bucketOfAccount(s.plan, initial.id)?.id) s.assignAccount(initial.id, chosen)
      s.notify(`${clean.name} updated`, true)
    } else {
      s.addAccount(clean, chosen)
      s.notify(`${clean.name} added`, true)
    }
    onDone()
  }

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); save() }}>
      <Field label="Bank" help={initial ? undefined : 'Its logo and colour follow, and Kash uses it to tell which statement is which.'}>
        <BankSelect value={bankId} onChange={onBankPicked} autoFocus={!initial} />
      </Field>
      <FieldRow>
        <Field label="Name">
          <input className="input" value={a.name} onChange={(e) => { setNamed(true); up({ name: e.target.value }) }} placeholder="e.g. Bills" />
        </Field>
        <Field label="Last 4 digits">
          <input className="input num" inputMode="numeric" maxLength={4} value={a.last4 ?? ''} onChange={(e) => up({ last4: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="Optional" />
        </Field>
      </FieldRow>
      {s.plan && (
        <Field label="Bucket" help={bucketId ? undefined : 'Our best guess. Change it if it belongs elsewhere.'}>
          <div className="row wrap" style={{ gap: 6 }}>
            {s.plan.buckets.map((b) => (
              <button key={b.id} type="button" className={`plan-acct ${chosen === b.id ? 'on' : ''}`} aria-pressed={chosen === b.id} onClick={() => setBucketId(b.id)}>
                <i className="dot" style={{ background: bucketColor(s.plan!, b.id) }} />{b.name}
              </button>
            ))}
          </div>
        </Field>
      )}
      <Field label="Opening balance" help={m.help}>
        <AmountInput value={m.amount} onChange={m.setAmount} currency={m.currency} currencies={m.currencies} onCurrency={m.setCurrency} label="Opening balance" />
      </Field>
      {noteOpen ? (
        <Field label="Notes" counter={`${a.purpose.length}/300`}>
          <NotesInput value={a.purpose} onChange={(v) => up({ purpose: v })} max={300} autoFocus={!initial?.purpose} placeholder="What it’s for, a target, anything Kash should know" />
        </Field>
      ) : (
        <button type="button" className="btn ghost sm add-note" onClick={() => setNoteOpen(true)}><StickyNote size={13} /> Add note</button>
      )}
      <FormFooter
        danger={initial && <button type="button" className="btn danger" onClick={() => { s.archiveAccount(initial.id); s.notify(`${initial.name} archived`, true); onDone() }}>Archive</button>}
        secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>}
        primary={<button className="btn primary" disabled={!a.name.trim()}>{initial ? 'Save account' : 'Add account'}</button>}
      />
    </form>
  )
}

/* ---------------- Rows ---------------- */

function RowBody({ a, balance, owed }: { a: Account; balance: number; owed: number }) {
  const banks = useStore((s) => s.banks)
  const bank = bankOfAccount(a, banks)
  const pct = a.target ? Math.min(100, (balance / a.target) * 100) : null
  return (
    <>
      <span className="acc-grip" aria-hidden><GripVertical size={14} /></span>
      <AccountLogo account={a} size={34} />
      <span className="acc-row-main">
        <span className="acc-row-name">
          {a.name}
          {a.last4 && <span className="acc-last4">··{a.last4}</span>}
        </span>
        <span className="acc-row-sub">{[bank?.name ?? a.institution.split('·')[0].trim(), KIND_LABEL[a.kind]].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="acc-row-tags">
        {owed > 0.005 && <span className="badge good">Owed {money(owed, { cents: false })}</span>}
        {owed < -0.005 && <span className="badge warn">Owes {money(-owed, { cents: false })}</span>}
        {pct !== null && (
          <span className="acc-target" title={`Target ${money(a.target!, { cents: false })}`}>
            <span className="progress"><span style={{ width: `${Math.max(3, pct)}%` }} /></span>
            <span className="tiny faint num">{Math.round(pct)}%</span>
          </span>
        )}
      </span>
      <span className="acc-row-bal num">{money(balance)}<NativeBal a={a} balance={balance} /></span>
    </>
  )
}

/** The balance in the account's own currency, when that differs from what's on screen. */
function NativeBal({ a, balance }: { a: Account; balance: number }) {
  const main = useStore((s) => s.currency)
  const shown = useStore((s) => s.displayCurrency || s.currency)
  const rates = useStore((s) => s.rates)
  if (!a.currency || a.currency === shown) return null
  return <span className="acc-native">{moneyIn(balance * rateBetween(rates, main, a.currency), a.currency, { cents: false })}</span>
}

function TileBody({ a, balance, owed }: { a: Account; balance: number; owed: number }) {
  const banks = useStore((s) => s.banks)
  const bank = bankOfAccount(a, banks)
  const pct = a.target ? Math.min(100, (balance / a.target) * 100) : null
  return (
    <>
      <span className="acc-tile-top">
        <AccountLogo account={a} size={36} />
        <span className="acc-row-main">
          <span className="acc-row-name">{a.name}{a.last4 && <span className="acc-last4">··{a.last4}</span>}</span>
          <span className="acc-row-sub">{[bank?.name ?? a.institution.split('·')[0].trim(), KIND_LABEL[a.kind]].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      <span className="acc-tile-bal num">{money(balance)}<NativeBal a={a} balance={balance} /></span>
      {a.purpose && <span className="acc-tile-note">{a.purpose}</span>}
      {pct !== null && (
        <span className="acc-target wide">
          <span className="progress"><span style={{ width: `${Math.max(3, pct)}%` }} /></span>
          <span className="tiny faint num">{Math.round(pct)}% of {money(a.target!, { cents: false })}</span>
        </span>
      )}
      <span className="acc-tile-tags">
        {owed > 0.005 && <span className="badge good">Owed {money(owed, { cents: false })}</span>}
        {owed < -0.005 && <span className="badge warn">Owes {money(-owed, { cents: false })}</span>}
        {Math.abs(owed) <= 0.005 && <span className="badge">Square</span>}
      </span>
    </>
  )
}

function RowMenu({ a, here, onEdit, onMove }: { a: Account; here?: string; onEdit: () => void; onMove: (bucketId: string) => void }) {
  const s = useStore()
  const pop = usePopover<HTMLSpanElement>()
  return (
    <span className="acc-menu" ref={pop.ref}>
      <button className="icon-btn" aria-label={`More for ${a.name}`} aria-haspopup="menu" aria-expanded={pop.open} onClick={() => pop.setOpen(!pop.open)}>
        <MoreHorizontal size={16} />
      </button>
      {pop.open && (
        <div className="menu-pop" role="menu">
          <button role="menuitem" onClick={() => { pop.setOpen(false); onEdit() }}><Pencil size={13} /> Edit</button>
          {s.plan && (
            <>
              <div className="menu-label">Move to</div>
              {s.plan.buckets.filter((b) => b.id !== here).map((b) => (
                <button key={b.id} role="menuitem" onClick={() => { pop.setOpen(false); onMove(b.id) }}>
                  <i className="dot" style={{ background: bucketColor(s.plan!, b.id) }} /> {b.name}
                </button>
              ))}
            </>
          )}
          <div className="menu-sep" />
          <button role="menuitem" className="danger" onClick={() => { pop.setOpen(false); s.archiveAccount(a.id); s.notify(`${a.name} archived`, true) }}><Archive size={13} /> Archive</button>
        </div>
      )}
    </span>
  )
}

/* ---------------- Confirm before a move lands ---------------- */

function MoveConfirm({ impact, at, onYes, onNo }: { impact: MoveImpact; at: DOMRect; onYes: () => void; onNo: () => void }) {
  const yes = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    yes.current?.focus()
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onNo() } }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [onNo])
  const w = 340
  const left = Math.min(Math.max(12, at.left), innerWidth - w - 12)
  const below = at.bottom + 10 + 230 < innerHeight
  const top = below ? at.bottom + 10 : Math.max(12, at.top - 10 - 230)
  const { account, from, to, amount } = impact
  const nm = account.name
  return createPortal(
    <div className="move-pop" role="dialog" aria-label={`Move ${nm}`} style={{ left, top, width: w }}>
      <div className="move-title">Move {nm} to <span style={{ color: to.color }}>{to.bucket.name}</span>?</div>
      <div className="move-lines">
        <div><i className="dot" style={{ background: to.color }} />{to.bucket.name} total<span className="spacer" /><span className="num faint">{money(to.total, { cents: false })}</span><ArrowRight size={11} /><span className="num">{money(impact.toAfter, { cents: false })}</span><span className="num good">+{money(amount, { cents: false })}</span></div>
        {from && <div><i className="dot" style={{ background: from.color }} />{from.bucket.name} total<span className="spacer" /><span className="num faint">{money(from.total, { cents: false })}</span><ArrowRight size={11} /><span className="num">{money(impact.fromAfter, { cents: false })}</span><span className="num bad">−{money(amount, { cents: false })}</span></div>}
      </div>
      <ul className="move-notes">
        {impact.becomesMain && <li>Future {to.bucket.name} shares will be sent here.</li>}
        {impact.repointed > 0 && <li>{impact.repointed} open transfer{impact.repointed === 1 ? '' : 's'} to send will be re-pointed.</li>}
        {impact.leavesEmpty && from && <li className="warn">{from.bucket.name} will have no account left. Its shares will wait until you add one.</li>}
        {!impact.becomesMain && !impact.repointed && !impact.leavesEmpty && <li>Nothing waiting to send changes.</li>}
      </ul>
      <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button className="btn sm" onClick={onNo}>Cancel</button>
        <button className="btn sm primary" ref={yes} onClick={onYes}>Move</button>
      </div>
    </div>,
    document.body,
  )
}

/* ---------------- Drag between buckets ---------------- */

interface Drag { id: string; from: string; over?: string; x: number; y: number; dx: number; dy: number; w: number; h: number; frozen?: boolean }
interface Pending { id: string; to: string; rect: DOMRect }

function useAccountDrag(onDrop: (id: string, to: string, rect: DOMRect) => void) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const press = useRef<{ id: string; from: string; x0: number; y0: number; x: number; y: number; el: HTMLElement; touch: boolean; timer?: number; started: boolean } | null>(null)
  const suppressClick = useRef(false)
  const set = (d: Drag | null) => { dragRef.current = d; setDrag(d) }

  const overAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('[data-bucket]')?.dataset.bucket

  const start = useCallback(() => {
    const p = press.current
    if (!p) return
    p.started = true
    const r = p.el.getBoundingClientRect()
    set({ id: p.id, from: p.from, over: p.from, x: p.x, y: p.y, dx: p.x0 - r.left, dy: p.y0 - r.top, w: r.width, h: r.height })
    document.body.classList.add('is-dragging')
    if (p.touch) navigator.vibrate?.(8)
  }, [])

  const end = useCallback(() => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', cancel)
    document.body.classList.remove('is-dragging')
    if (press.current?.timer) clearTimeout(press.current.timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const move = useCallback((e: PointerEvent) => {
    const p = press.current
    if (!p) return
    p.x = e.clientX
    p.y = e.clientY
    if (!p.started) {
      if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 6) {
        if (p.touch) { end(); press.current = null } // a swipe is a scroll, not a drag
        else start()
      }
      return
    }
    const d = dragRef.current
    if (d) set({ ...d, x: e.clientX, y: e.clientY, over: overAt(e.clientX, e.clientY) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end])

  const springBack = useCallback(() => {
    const d = dragRef.current
    const clone = document.querySelector<HTMLElement>('.lifted')
    const home = d && document.querySelector<HTMLElement>(`[data-acc="${d.id}"]`)
    if (!d || !clone || !home || reduceMotion()) return set(null)
    const r = home.getBoundingClientRect()
    const anim = clone.animate(
      [{ transform: 'translate(0,0) scale(1.02)' }, { transform: `translate(${r.left - (d.x - d.dx)}px, ${r.top - (d.y - d.dy)}px) scale(1)` }],
      { duration: 340, easing: 'cubic-bezier(.34,1.45,.64,1)', fill: 'forwards' },
    )
    anim.onfinish = () => set(null)
  }, [])

  const up = useCallback(() => {
    const p = press.current
    end()
    press.current = null
    if (!p?.started) return
    suppressClick.current = true
    setTimeout(() => (suppressClick.current = false), 0)
    const last = dragRef.current
    const d = last && { ...last, over: overAt(p.x, p.y) ?? last.over }
    if (d?.over && d.over !== d.from) {
      set({ ...d, frozen: true })
      onDrop(d.id, d.over, new DOMRect(d.x - d.dx, d.y - d.dy, d.w, d.h))
    } else springBack()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [end, springBack, onDrop])

  const cancel = useCallback(() => { end(); press.current = null; springBack() }, [end, springBack])

  // Long-press drags on touch: once lifted, stop the page scrolling under the finger.
  useEffect(() => {
    const tm = (e: TouchEvent) => { if (press.current?.started) e.preventDefault() }
    window.addEventListener('touchmove', tm, { passive: false })
    return () => window.removeEventListener('touchmove', tm)
  }, [])

  const onPointerDown = (e: React.PointerEvent<HTMLElement>, id: string, from: string) => {
    if (e.button !== 0 || dragRef.current) return
    if ((e.target as HTMLElement).closest('button, a, input, .menu-pop')) return
    const touch = e.pointerType === 'touch'
    press.current = { id, from, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, el: e.currentTarget, touch, started: false }
    if (touch) press.current.timer = window.setTimeout(start, 260)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
  }

  return { drag, set, springBack, onPointerDown, suppressClick }
}

/* ---------------- Page ---------------- */

export function Accounts() {
  const s = useStore()
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [pending, setPending] = useState<Pending | null>(null)
  const [view, setView] = useView('accounts', 'list')
  const Body = view === 'cards' ? TileBody : RowBody
  const bal = balances(s)
  const pos = loanPositions(s)
  const live = s.accounts.filter((a) => !a.archived)
  const grouped = byPlan(s) && !!s.plan
  const groups: BucketSummary[] = grouped ? bucketSummary(s.plan!, live, bal, s.incomes) : []
  const total = live.reduce((x, a) => x + (bal[a.id] ?? 0), 0)

  // Rows glide to where they land after a move (FLIP).
  const flip = useRef<Map<string, DOMRect> | null>(null)
  const snapshotRows = (moved?: { id: string; rect: DOMRect }) => {
    const m = new Map<string, DOMRect>()
    document.querySelectorAll<HTMLElement>('[data-acc]').forEach((el) => m.set(el.dataset.acc!, el.getBoundingClientRect()))
    if (moved) m.set(moved.id, moved.rect)
    flip.current = m
  }
  useLayoutEffect(() => {
    const before = flip.current
    if (!before) return
    flip.current = null
    if (reduceMotion()) return
    document.querySelectorAll<HTMLElement>('[data-acc]').forEach((el) => {
      const was = before.get(el.dataset.acc!)
      if (!was) return
      const now = el.getBoundingClientRect()
      const dx = was.left - now.left
      const dy = was.top - now.top
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.9,.25,1.12)' })
    })
  })

  const onDrop = useCallback((id: string, to: string, rect: DOMRect) => setPending({ id, to, rect }), [])
  const dnd = useAccountDrag(onDrop)

  const impact = pending && s.plan ? moveImpact(s.plan, s.accounts, bal, s.incomes, pending.id, pending.to) : null

  const confirmMove = () => {
    if (!pending || !impact) return
    snapshotRows({ id: pending.id, rect: pending.rect })
    s.checkpoint()
    s.assignAccount(pending.id, pending.to)
    dnd.set(null)
    setPending(null)
    setCollapsed((c) => { const n = new Set(c); n.delete(pending.to); return n })
    s.notify(`Moved ${impact.account.name} to ${impact.to.bucket.name}`, true)
  }
  const cancelMove = useCallback(() => {
    setPending(null)
    dnd.springBack()
  }, [dnd])

  const askMove = (a: Account, to: string) => {
    const el = document.querySelector<HTMLElement>(`[data-acc="${a.id}"]`)
    setPending({ id: a.id, to, rect: el?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2 - 170, 200, 340, 56) })
  }

  const row = (a: Account, bucketId?: string) => {
    const dragging = dnd.drag?.id === a.id
    return (
      <div
        key={a.id}
        data-acc={a.id}
        className={`${view === 'cards' ? 'acc-tile' : 'acc-row'} ${dragging ? 'placeholder' : ''} ${bucketId ? 'can-drag' : ''}`}
        role="listitem"
        onPointerDown={bucketId ? (e) => dnd.onPointerDown(e, a.id, bucketId) : undefined}
        onClick={(e) => { if (dnd.suppressClick.current || (e.target as HTMLElement).closest('button, .menu-pop')) return; setEditing(a) }}
      >
        <Body a={a} balance={bal[a.id] ?? 0} owed={pos[a.id] ?? 0} />
        <RowMenu a={a} here={bucketId} onEdit={() => setEditing(a)} onMove={(to) => askMove(a, to)} />
      </div>
    )
  }

  const owedTotal = Object.values(pos).reduce((x, v) => x + Math.max(0, v), 0)
  const loanCount = openLoans(s.loans).length
  const savings = live.filter((a) => a.kind === 'savings' || a.kind === 'investment').reduce((x, a) => x + (bal[a.id] ?? 0), 0)
  const nwSpark = netWorthSeries(s, 60, 4).map((p) => p.total)
  const kpis: Kpi[] = [
    { key: 'tot', label: 'Total balance', icon: Wallet, value: money(total, { cents: false }), delta: nwSpark.length > 1 && nwSpark[0] ? ((nwSpark[nwSpark.length - 1] - nwSpark[0]) / Math.abs(nwSpark[0])) * 100 : null, spark: nwSpark },
    { key: 'sav', label: 'Saved and invested', icon: PiggyBank, value: money(savings, { cents: false }), foot: total > 0 ? `${Math.round((savings / total) * 100)}% of everything` : '' },
    { key: 'owe', label: 'Lent between accounts', icon: Scale, value: money(owedTotal, { cents: false }), foot: `${loanCount} open loan${loanCount === 1 ? '' : 's'}`, onOpen: () => s.setPage('balance') },
    { key: 'n', label: 'Accounts', icon: Landmark, value: String(live.length), foot: `${new Set(live.map((a) => (bankOfAccount(a)?.name ?? a.institution).split('·')[0].trim())).size} banks` },
  ]
  const ranked = [...live].sort((a, b) => (bal[b.id] ?? 0) - (bal[a.id] ?? 0))

  const dragged = dnd.drag && live.find((a) => a.id === dnd.drag!.id)

  return (
    <>
      <PageHeader
        title="Accounts"
        sub={grouped ? `${live.length} accounts in ${groups.length} buckets. Drag one to move it.` : `${live.length} accounts`}
        actions={<><ViewToggle value={view} onChange={setView} /><button className="btn primary" onClick={() => setEditing('new')}><Plus size={15} /> Add account</button></>}
      />
      <KpiRow items={kpis} />
      <div className="acc-layout">
        <div className="acc-sections" role="list">
          {grouped ? (
            groups.map((g) => {
              const open = !collapsed.has(g.bucket.id)
              const isTarget = !!dnd.drag && dnd.drag.over === g.bucket.id && dnd.drag.from !== g.bucket.id
              const share = total > 0 ? Math.max(0, g.total) / total : 0
              return (
                <section key={g.bucket.id} data-bucket={g.bucket.id} className={`card bk-sec ${isTarget ? 'drop-target' : ''} ${open ? '' : 'closed'}`} style={{ ['--bk' as string]: g.color }}>
                  <button className="bk-head" aria-expanded={open} onClick={() => setCollapsed((c) => { const n = new Set(c); if (n.has(g.bucket.id)) n.delete(g.bucket.id); else n.add(g.bucket.id); return n })}>
                    <ChevronDown size={15} className="bk-chev" />
                    <span className="bk-name"><i className="dot" />{g.bucket.name}</span>
                    <span className="bk-pct">{g.bucket.percent}%</span>
                    <span className="spacer" />
                    <span className="bk-fig"><span className="k">This month</span><span className="num">{money(g.thisMonth, { cents: false })}</span></span>
                    <span className="bk-fig strong"><span className="k">Total</span><span className="num">{money(g.total, { cents: false })}</span></span>
                  </button>
                  <div className="bk-share" aria-hidden><span style={{ width: `${share * 100}%` }} /></div>
                  {open && (
                    <div className={view === 'cards' ? 'bk-tiles' : 'bk-rows'}>
                      {g.accounts.map((a) => row(a, g.bucket.id))}
                      {isTarget && dnd.drag && <div className="acc-drop-slot" style={{ height: dnd.drag.h }}>Drop to move here</div>}
                      {!g.accounts.length && !isTarget && <div className="bk-empty">Drag an account here, or pick this bucket when you add one.</div>}
                    </div>
                  )}
                </section>
              )
            })
          ) : (
            <section className="card bk-sec">
              <div className={view === 'cards' ? 'bk-tiles' : 'bk-rows'}>{live.map((a) => row(a))}</div>
            </section>
          )}
        </div>

        <aside className="card acc-summary">
          <div className="k">Total balance</div>
          <div className="acc-total num">{money(total)}</div>
          {!grouped && (
            <Leaders rows={ranked.map((a) => ({
              key: a.id,
              icon: <AccountLogo account={a} size={30} />,
              name: a.name,
              count: money(bal[a.id] ?? 0, { cents: false }),
              share: total > 0 ? Math.max(0, bal[a.id] ?? 0) / total : 0,
              color: `var(--series-${a.colorSlot})`,
              pct: `${total > 0 ? Math.round((Math.max(0, bal[a.id] ?? 0) / total) * 100) : 0}%`,
              onOpen: () => setEditing(a),
            }))} />
          )}
          {grouped && (
            <>
              <div className="split-bar" aria-hidden>
                {groups.map((g) => <span key={g.bucket.id} style={{ flexGrow: Math.max(0, g.total), background: g.color }} />)}
              </div>
              <ul className="split-legend">
                {groups.map((g) => (
                  <li key={g.bucket.id}>
                    <i className="dot" style={{ background: g.color }} />
                    <span className="nm">{g.bucket.name}</span>
                    <span className="tiny faint num">{total > 0 ? Math.round((Math.max(0, g.total) / total) * 100) : 0}%</span>
                    <span className="spacer" />
                    <span className="num">{money(g.total, { cents: false })}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>

      {dnd.drag && dragged &&
        createPortal(
          <div className={`${view === 'cards' ? 'acc-tile' : 'acc-row'} lifted ${dnd.drag.frozen ? 'frozen' : ''}`} style={{ left: dnd.drag.x - dnd.drag.dx, top: dnd.drag.y - dnd.drag.dy, width: dnd.drag.w, height: dnd.drag.h }}>
            <Body a={dragged} balance={bal[dragged.id] ?? 0} owed={pos[dragged.id] ?? 0} />
          </div>,
          document.body,
        )}

      {pending && impact && <MoveConfirm impact={impact} at={pending.rect} onYes={confirmMove} onNo={cancelMove} />}

      {editing && (
        <Modal title={editing === 'new' ? 'New account' : `Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <AccountForm initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </>
  )
}
