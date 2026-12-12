import { useMemo, useState } from 'react'
import { Money } from '../components/Money'
import { Bell, BellOff, Check, MoreHorizontal, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { CADENCE, detectRecurring, dueLabel, dueWithin, monthlyTotal, nextDue, type BillSuggestion } from '../lib/bills'
import { bucketColor, bucketOfAccount } from '../lib/plan'
import { CATEGORIES } from '../lib/categories'
import { daysBetween, money, prettyDate, todayISO } from '../lib/format'
import type { Bill, Cadence } from '../lib/types'
import { PageHeader } from '../components/PageHeader'
import { Empty, Modal } from '../components/ui'
import { AccountSelect, AmountInput, Field, FieldRow, FormFooter, useMoneyField } from '../components/forms'
import { AccountLogo } from '../components/BankLogo'
import { usePopover } from '../components/usePopover'

function BillForm({ initial, draft, onDone }: { initial?: Bill; draft?: BillSuggestion; onDone: () => void }) {
  const s = useStore()
  const live = s.accounts.filter((a) => !a.archived)
  const [name, setName] = useState(initial?.name ?? draft?.name ?? '')
  const m = useMoneyField({ amount: initial?.amount ?? draft?.amount, original: initial?.original })
  const [cadence, setCadence] = useState<Cadence>(initial?.cadence ?? draft?.cadence ?? 'monthly')
  const [date, setDate] = useState(initial ? nextDue(initial) : draft?.nextDate ?? todayISO())
  const [acc, setAcc] = useState(initial?.accountId ?? draft?.accountId ?? live[0]?.id ?? '')
  const [remind, setRemind] = useState(initial?.remindDays ?? 3)
  const [category, setCategory] = useState(initial?.category ?? draft?.category ?? 'Subscriptions')
  const ok = name.trim() && m.inMain > 0
  const save = () => {
    if (!ok) return
    const b = { name: name.trim(), amount: +m.inMain.toFixed(2), original: m.original, cadence, nextDate: date, accountId: acc || undefined, remindDays: remind, category }
    if (initial) {
      s.updateBill(initial.id, b)
      s.notify('Bill saved', true)
    } else {
      s.addBill({ ...b, source: draft ? 'detected' : 'manual', key: draft?.key })
      s.notify(`${b.name} added to bills`, true)
    }
    onDone()
  }
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); save() }}>
      <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Internet" autoFocus={!initial && !draft} /></Field>
      <FieldRow>
        <Field label="Amount" help={m.help}><AmountInput value={m.amount} onChange={m.setAmount} currency={m.currency} currencies={m.currencies} onCurrency={m.setCurrency} /></Field>
        <Field label="Next due"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </FieldRow>
      <Field label="How often">
        <div className="kind-pick" role="radiogroup" aria-label="How often">
          {(Object.keys(CADENCE) as Cadence[]).map((c) => (
            <button key={c} type="button" role="radio" aria-checked={cadence === c} className={cadence === c ? 'on' : ''} onClick={() => setCadence(c)}>{CADENCE[c].label.replace('Every 3 months', 'Quarterly')}</button>
          ))}
        </div>
      </Field>
      <FieldRow>
        <Field label="Paid from" help={acc && s.plan ? `From the ${bucketOfAccount(s.plan, acc)?.name ?? ''} bucket` : undefined}><AccountSelect value={acc} onChange={setAcc} /></Field>
        <Field label="Remind me">
          <select className="select" value={remind} onChange={(e) => setRemind(Number(e.target.value))}>
            {[1, 2, 3, 5, 7].map((d) => <option key={d} value={d}>{d} day{d === 1 ? '' : 's'} before</option>)}
          </select>
        </Field>
      </FieldRow>
      <Field label="Category">
        <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.filter((c) => !['Salary', 'Side income', 'Transfer', 'Investing'].includes(c)).map((c) => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <FormFooter
        danger={initial && <button type="button" className="btn danger" onClick={() => { s.removeBill(initial.id); s.notify(`${initial.name} removed`, true); onDone() }}>Remove</button>}
        secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>}
        primary={<button className="btn primary" disabled={!ok}>{initial ? 'Save bill' : 'Add bill'}</button>}
      />
    </form>
  )
}

function BillMenu({ b, onEdit }: { b: Bill; onEdit: () => void }) {
  const s = useStore()
  const pop = usePopover<HTMLSpanElement>()
  return (
    <span className="acc-menu" ref={pop.ref}>
      <button className="icon-btn" aria-label={`More for ${b.name}`} aria-haspopup="menu" aria-expanded={pop.open} onClick={() => pop.setOpen(!pop.open)}><MoreHorizontal size={16} /></button>
      {pop.open && (
        <div className="menu-pop" role="menu">
          <button role="menuitem" onClick={() => { pop.setOpen(false); onEdit() }}><Pencil size={13} /> Edit</button>
          <button role="menuitem" onClick={() => { pop.setOpen(false); s.payBill(b.id, { log: false }); s.notify(`Skipped this ${b.name}`, true) }}><X size={13} /> Skip this one</button>
          <div className="menu-sep" />
          <button role="menuitem" className="danger" onClick={() => { pop.setOpen(false); s.removeBill(b.id); s.notify(`${b.name} removed`, true) }}><Trash2 size={13} /> Remove</button>
        </div>
      )}
    </span>
  )
}

function BillRow({ b, onEdit }: { b: Bill; onEdit: () => void }) {
  const s = useStore()
  const acc = s.accounts.find((a) => a.id === b.accountId)
  const bucket = b.accountId ? bucketOfAccount(s.plan, b.accountId) : undefined
  const due = nextDue(b)
  const lab = dueLabel(due)
  const soon = daysBetween(todayISO(), due) <= 7
  return (
    <div className="bill-row">
      {acc ? <AccountLogo account={acc} size={32} /> : <span className="bill-blank" />}
      <span className="bill-main">
        <span className="bill-name">{b.name}</span>
        <span className="bill-sub">
          {CADENCE[b.cadence].label}
          {bucket && <> · <i className="dot" style={{ background: bucketColor(s.plan!, bucket.id) }} /> {bucket.name}</>}
        </span>
      </span>
      <span className={`bill-due ${lab.tone}`}>{lab.text}</span>
      <span className="bill-amt num">{money(b.amount)}</span>
      {soon ? (
        <button className="btn sm" onClick={() => { s.payBill(b.id); s.notify(`${b.name} paid${acc ? ` from ${acc.name}` : ''}`, true) }}><Check size={13} /> Paid</button>
      ) : <span className="bill-pay-gap" />}
      <BillMenu b={b} onEdit={onEdit} />
    </div>
  )
}

export function Bills() {
  const s = useStore()
  const [editing, setEditing] = useState<Bill | 'new' | BillSuggestion | null>(null)
  const today = todayISO()
  const week = dueWithin(s.bills, 7, today)
  const weekTotal = week.reduce((x, w) => x + w.bill.amount, 0)
  const sorted = [...s.bills].sort((a, b) => nextDue(a, today).localeCompare(nextDue(b, today)))
  const known = new Set([...s.bills.map((b) => b.key).filter(Boolean), ...s.billsDismissed])
  const suggestions = useMemo(
    () => detectRecurring(s.transactions, s.statement?.rows ?? [], today).filter((x) => !known.has(x.key) && !s.bills.some((b) => b.name.toLowerCase() === x.name.toLowerCase())),
    [s.transactions, s.statement, s.bills, s.billsDismissed], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const canNotify = typeof Notification !== 'undefined'

  return (
    <>
      <PageHeader
        title="Bills"
        sub="Bills and subscriptions that come round, what’s due next, and a nudge before they hit."
        actions={<button className="btn primary" onClick={() => setEditing('new')}><Plus size={15} /> Add bill</button>}
      />

      <div className="grid g-hero" style={{ alignItems: 'start' }}>
        <div className="stack">
          <section className="card bills-hero">
            <div>
              <div className="eyebrow">Every month</div>
              <div className="hero-number num"><Money value={monthlyTotal(s.bills)} intro /></div>
              <div className="muted small">
                {week.length ? <>{week.length} due this week · <b className="num">{money(weekTotal)}</b></> : s.bills.length ? 'Nothing due this week.' : 'Add your bills, or let Kash find them in your ledger.'}
              </div>
            </div>
            <label className="switch-row" title={canNotify ? undefined : 'This browser can’t show notifications'}>
              <input
                type="checkbox"
                checked={s.billReminders}
                disabled={!canNotify}
                onChange={async (e) => {
                  if (!e.target.checked) { s.setBillReminders(false); return }
                  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
                  s.setBillReminders(p === 'granted')
                  s.notify(p === 'granted' ? 'Reminders on. You’ll get a notification before each bill.' : 'Notifications are blocked. Reminders still show in Kashalo.')
                }}
              />
              {s.billReminders ? <Bell size={14} /> : <BellOff size={14} />} Notify me
            </label>
          </section>

          <section className="card">
            <div className="card-head"><h2 className="card-title">Coming up</h2><span className="hint">{s.bills.length} bill{s.bills.length === 1 ? '' : 's'}</span></div>
            {sorted.length === 0 ? (
              <Empty title="No bills yet">Add one, or add what Kash spotted.</Empty>
            ) : (
              <div className="bill-list">{sorted.map((b) => <BillRow key={b.id} b={b} onEdit={() => setEditing(b)} />)}</div>
            )}
          </section>
        </div>

        <section className="card">
          <div className="card-head"><h2 className="card-title"><Sparkles size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />Kash spotted these</h2></div>
          <div className="small muted" style={{ marginBottom: 10 }}>Charges that repeat in your ledger and statements: same payee, similar amount, regular timing.</div>
          {suggestions.length === 0 ? (
            <Empty title="Nothing new">New repeats show up here as you add entries or statements.</Empty>
          ) : (
            <div className="list">
              {suggestions.map((x) => (
                <div key={x.key} className="list-row" style={{ alignItems: 'center' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 500 }}>{x.name}</div>
                    <div className="tiny faint">{CADENCE[x.cadence].label} · seen {x.count}× · next {prettyDate(x.nextDate)}</div>
                  </div>
                  <span className="num" style={{ fontWeight: 500 }}>{money(x.amount)}</span>
                  <button className="btn sm" onClick={() => setEditing(x)}>Add</button>
                  <button className="icon-btn" aria-label={`${x.name} isn't a bill`} title="Not a bill" onClick={() => s.dismissBillSuggestion(x.key)}><X size={14} /></button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {editing && (
        <Modal
          title={editing === 'new' ? 'New bill' : 'key' in editing && !('id' in editing) ? 'Add this bill' : 'Edit bill'}
          onClose={() => setEditing(null)}
        >
          <BillForm
            initial={editing !== 'new' && 'id' in editing ? editing : undefined}
            draft={editing !== 'new' && !('id' in editing) ? editing : undefined}
            onDone={() => setEditing(null)}
          />
        </Modal>
      )}
    </>
  )
}
