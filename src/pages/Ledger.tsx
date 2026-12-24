import { useMemo, useState } from 'react'
import { ArrowRight, Download, MoreHorizontal, Plus, Search, Upload } from 'lucide-react'
import Papa from 'papaparse'
import { useStore } from '../lib/store'
import { outstanding } from '../lib/finance'
import { money, monthKey, monthLabel, prettyDate, todayISO } from '../lib/format'
import { CATEGORIES } from '../lib/categories'
import { PageHeader } from '../components/PageHeader'
import { AccountChip, Modal, Seg, useAccountName } from '../components/ui'
import { ImportSheet } from '../components/ImportSheet'
import { autoEntries, isAuto } from '../lib/ledgerFeed'
import { AccountSelect, AmountInput, ContactSelect, Field, FieldRow, FormFooter, useMoneyField } from '../components/forms'
import { AccountLogo } from '../components/BankLogo'
import type { Loan, Transaction } from '../lib/types'
import { KTable } from '../components/KTable'
import { Chip } from '@/components/base/badges/chip'
import { Checkbox } from '@/components/base/checkbox/checkbox'
import { CategoryIcon } from '../components/categoryIcon'
import { useViewport } from '../lib/viewport'

/** Phones: entries as a list grouped by day, like a bank app. Tap one to edit it. */
function DayList<T>({ rows, dateOf, render, empty, onOpen }: { rows: T[]; dateOf: (r: T) => string; render: (r: T) => React.ReactNode; empty: string; onOpen?: (r: T) => void }) {
  const [shown, setShown] = useState(60)
  if (!rows.length) return <div className="empty">{empty}</div>
  const groups: { day: string; rows: T[] }[] = []
  for (const r of rows.slice(0, shown)) {
    const d = dateOf(r)
    if (groups[groups.length - 1]?.day === d) groups[groups.length - 1].rows.push(r)
    else groups.push({ day: d, rows: [r] })
  }
  return (
    <div className="day-list">
      {groups.map((g) => (
        <section key={g.day}>
          <h3 className="day-head">{prettyDate(g.day, true)}</h3>
          <div className="day-card">
            {g.rows.map((r, i) => (
              <button key={i} className="day-row" onClick={() => onOpen?.(r)} disabled={!onOpen}>{render(r)}</button>
            ))}
          </div>
        </section>
      ))}
      {rows.length > shown && <button className="btn day-more" onClick={() => setShown(shown + 60)}>Show {Math.min(60, rows.length - shown)} more</button>}
    </div>
  )
}

type Tab = 'spending' | 'loans' | 'repayments'

function download(name: string, rows: Record<string, unknown>[]) {
  const blob = new Blob([Papa.unparse(rows)], { type: 'text/csv' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

/** A spreadsheet cell that commits on blur / Enter, so each edit is one undo step. */
function Cell({ value, onCommit, type = 'text', align, list }: { value: string | number; onCommit: (v: string) => void; type?: string; align?: 'r'; list?: string }) {
  return (
    <input
      key={String(value)}
      className={`cell ${align ?? ''} ${type === 'number' ? 'num' : ''}`}
      defaultValue={value}
      type={type}
      step={type === 'number' ? '0.01' : undefined}
      list={list}
      onBlur={(e) => e.target.value !== String(value) && onCommit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          ;(e.target as HTMLInputElement).value = String(value)
          ;(e.target as HTMLInputElement).blur()
        }
      }}
    />
  )
}

function SelectCell({ value, options, onCommit }: { value: string; options: { value: string; label: string }[]; onCommit: (v: string) => void }) {
  return (
    <select className="cell" value={value} onChange={(e) => onCommit(e.target.value)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

function EntryForm({ accountId, initial, onDone }: { accountId?: string; initial?: Transaction; onDone: () => void }) {
  const s = useStore()
  const live = s.accounts.filter((a) => !a.archived)
  const [dir, setDir] = useState<'out' | 'in'>(initial && initial.amount > 0 ? 'in' : 'out')
  const [acc, setAcc] = useState(initial?.accountId ?? accountId ?? live[0]?.id ?? '')
  const m = useMoneyField({ amount: initial ? Math.abs(initial.amount) : undefined, original: initial?.original, currency: s.accounts.find((a) => a.id === acc)?.currency })
  const [date, setDate] = useState(initial?.date ?? todayISO())
  const [contactId, setContactId] = useState<string | undefined>(initial?.contactId)
  const [category, setCategory] = useState(initial?.category ?? 'Other')
  const [description, setDescription] = useState(initial?.description ?? '')
  const n = m.inMain
  const save = () => {
    if (!(n > 0) || !acc) return
    const t = { original: m.original, date, accountId: acc, amount: dir === 'out' ? -n : n, description: description.trim() || s.contacts.find((c) => c.id === contactId)?.name || category, category, kind: (category === 'Transfer' ? 'transfer' : dir === 'out' ? 'expense' : 'income') as Transaction['kind'], contactId }
    if (initial) {
      s.checkpoint()
      s.updateTransaction(initial.id, t)
      s.notify('Entry saved', true)
    } else {
      s.addTransaction({ ...t, source: 'manual' })
      s.notify(`${dir === 'out' ? 'Spending' : 'Income'} of ${money(n)} added`, true)
    }
    onDone()
  }
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="kind-pick" role="radiogroup" aria-label="Money in or out">
        <button type="button" role="radio" aria-checked={dir === 'out'} className={dir === 'out' ? 'on' : ''} onClick={() => setDir('out')}>Money out</button>
        <button type="button" role="radio" aria-checked={dir === 'in'} className={dir === 'in' ? 'on' : ''} onClick={() => setDir('in')}>Money in</button>
      </div>
      <FieldRow>
        <Field label="Amount" help={m.help}><AmountInput value={m.amount} onChange={m.setAmount} currency={m.currency} currencies={m.currencies} onCurrency={m.setCurrency} autoFocus /></Field>
        <Field label="Date"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </FieldRow>
      <FieldRow>
        <Field label="Account"><AccountSelect value={acc} onChange={setAcc} /></Field>
        <Field label="Contact"><ContactSelect value={contactId} onChange={setContactId} placeholder={dir === 'out' ? 'Who was paid?' : 'Who paid you?'} /></Field>
      </FieldRow>
      <Field label="Category">
        <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="Description"><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Groceries at the market" /></Field>
      <FormFooter
        secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>}
        danger={initial && <button type="button" className="btn danger" onClick={() => { s.deleteTransaction(initial.id); s.notify('Entry deleted', true); onDone() }}>Delete</button>}
        primary={<button className="btn primary" disabled={!(n > 0) || !acc}>{initial ? 'Save entry' : 'Add entry'}</button>}
      />
    </form>
  )
}

function LoanForm({ initial, onDone }: { initial?: Loan; onDone: () => void }) {
  const s = useStore()
  const live = s.accounts.filter((a) => !a.archived)
  const m = useMoneyField({ amount: initial?.amount, original: initial?.original })
  const [date, setDate] = useState(initial?.date ?? todayISO())
  const [lender, setLender] = useState(initial?.lenderId ?? live[0]?.id ?? '')
  const [borrower, setBorrower] = useState(initial?.borrowerId ?? live[1]?.id ?? '')
  const [mode, setMode] = useState<Loan['mode']>(initial?.mode ?? 'transfer')
  const [reason, setReason] = useState(initial?.reason ?? '')
  const n = m.inMain
  const ok = n > 0 && lender && borrower && lender !== borrower
  const save = () => {
    if (!ok) return
    const l = { original: m.original, date, lenderId: lender, borrowerId: borrower, amount: n, reason: reason.trim() || (mode === 'covered' ? 'Covered a cost' : 'Money moved'), mode }
    if (initial) {
      s.checkpoint()
      s.updateLoan(initial.id, l)
      s.notify('Loan saved', true)
    } else {
      s.addLoan({ ...l, source: 'manual' })
      s.notify(`Loan of ${money(n)} added to balance`, true)
    }
    onDone()
  }
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="kind-pick" role="radiogroup" aria-label="What happened">
        <button type="button" role="radio" aria-checked={mode === 'transfer'} className={mode === 'transfer' ? 'on' : ''} onClick={() => setMode('transfer')}>Money moved</button>
        <button type="button" role="radio" aria-checked={mode === 'covered'} className={mode === 'covered' ? 'on' : ''} onClick={() => setMode('covered')}>Covered a cost</button>
      </div>
      <FieldRow>
        <Field label="Amount" help={m.help}><AmountInput value={m.amount} onChange={m.setAmount} currency={m.currency} currencies={m.currencies} onCurrency={m.setCurrency} autoFocus /></Field>
        <Field label="Date borrowed"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </FieldRow>
      <FieldRow>
        <Field label={mode === 'covered' ? 'Paid by' : 'Taken from'}><AccountSelect value={lender} onChange={setLender} /></Field>
        <Field label="Owed by" error={lender === borrower ? 'Pick two different accounts' : undefined}><AccountSelect value={borrower} onChange={setBorrower} /></Field>
      </FieldRow>
      <Field label="Reason"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Groceries before payday" /></Field>
      <FormFooter
        secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>}
        danger={initial && <button type="button" className="btn danger" onClick={() => { s.deleteLoan(initial.id); s.notify('Loan deleted', true); onDone() }}>Delete</button>}
        primary={<button className="btn primary" disabled={!ok}>{initial ? 'Save loan' : 'Add loan'}</button>}
      />
    </form>
  )
}

/** Account cell: the bank logo beside an editable picker. */
function AccountCell({ value, options, onCommit }: { value: string; options: { value: string; label: string }[]; onCommit: (v: string) => void }) {
  const acc = useStore((s) => s.accounts.find((a) => a.id === value))
  return (
    <span className="cell-acc">
      {acc && <AccountLogo account={acc} size={18} />}
      <SelectCell value={value} options={options} onCommit={onCommit} />
    </span>
  )
}

export function Ledger() {
  const s = useStore()
  const nameOf = useAccountName()
  const [tab, setTab] = useState<Tab>('spending')
  const [acct, setAcct] = useState('all')
  const [month, setMonth] = useState(monthKey(todayISO()))
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState(() => {
    const hint = useStore.getState().ledgerQuery
    if (hint) useStore.getState().setLedgerQuery('')
    return hint
  })
  const [status, setStatus] = useState<'open' | 'all' | 'balanced'>('open')
  const [adding, setAdding] = useState<'entry' | 'loan' | null>(null)
  const [editingTxn, setEditingTxn] = useState<Transaction | null>(null)
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null)
  const accOptions = s.accounts.filter((a) => !a.archived).map((a) => ({ value: a.id, label: a.name }))
  // Opening balances and both sides of every transfer marked sent, so the ledger shows all money that moved.
  const auto = useMemo(() => autoEntries(s, nameOf), [s.accounts, s.transactions, s.loans, s.settlements]) // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => [...s.transactions, ...auto], [s.transactions, auto])
  const months = useMemo(() => [...new Set(all.map((t) => monthKey(t.date)))].sort().reverse(), [all])
  const [importing, setImporting] = useState(false)

  const editTxn = (id: string, patch: Partial<Transaction>) => {
    s.checkpoint()
    s.updateTransaction(id, patch)
  }
  const editLoan = (id: string, patch: Partial<Loan>) => {
    s.checkpoint()
    s.updateLoan(id, patch)
  }

  const txns = all
    .filter((t) => (acct === 'all' || t.accountId === acct) && (month === 'all' || monthKey(t.date) === month) && (cat === 'all' || t.category === cat) && (!q || t.description.toLowerCase().includes(q.toLowerCase()) || !!s.contacts.find((c) => c.id === t.contactId)?.name.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.date.localeCompare(a.date))
  const loans = s.loans
    .filter((l) => (acct === 'all' || l.lenderId === acct || l.borrowerId === acct) && (status === 'all' || l.status === status) && (!q || l.reason.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.date.localeCompare(a.date))
  const reps = s.settlements.filter((x) => acct === 'all' || x.fromId === acct || x.toId === acct).sort((a, b) => b.date.localeCompare(a.date))

  const phone = useViewport() === 'phone'
  const totalOut = txns.filter((t) => t.amount < 0 && t.kind !== 'transfer').reduce((x, t) => x - t.amount, 0)
  const totalIn = txns.filter((t) => t.amount > 0 && t.kind !== 'transfer').reduce((x, t) => x + t.amount, 0)

  return (
    <>
      <PageHeader
        title="Ledger"
        sub="Every entry, editable like a spreadsheet. Changes save as you go."
        actions={
          <>
        <button
          className="btn"
          onClick={() =>
            tab === 'spending'
              ? download('kashalo-spending.csv', txns.map((t) => ({ date: t.date, account: nameOf(t.accountId), contact: s.contacts.find((c) => c.id === t.contactId)?.name ?? '', description: t.description, category: t.category, amount: t.amount })))
              : tab === 'loans'
                ? download('kashalo-loans.csv', loans.map((l) => ({ date: l.date, from: nameOf(l.lenderId), to: nameOf(l.borrowerId), reason: l.reason, mode: l.mode, amount: l.amount, repaid: l.repaid, outstanding: outstanding(l), status: l.status })))
                : download('kashalo-repayments.csv', reps.map((r) => ({ date: r.date, from: nameOf(r.fromId), to: nameOf(r.toId), amount: r.amount, note: r.note ?? '' })))
          }
        >
          <Download size={15} /> Export CSV
        </button>
        {tab === 'spending' && <button className="btn" onClick={() => setImporting(true)}><Upload size={15} /> Import</button>}
            {tab !== 'repayments' && <button className="btn primary" onClick={() => setAdding(tab === 'loans' ? 'loan' : 'entry')}><Plus size={15} /> {tab === 'loans' ? 'Add loan' : 'Add entry'}</button>}
          </>
        }
      />

      <div className="toolbar">
        <Seg value={tab} onChange={setTab} options={[{ value: 'spending', label: 'Spending & income' }, { value: 'loans', label: 'Loans between accounts' }, { value: 'repayments', label: 'Repayments' }]} />
        <span className="spacer" />
        <label className="search">
          <Search size={15} />
          <input placeholder="Search entries" aria-label="Search entries" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <select className="select sm" value={acct} onChange={(e) => setAcct(e.target.value)}>
          <option value="all">All accounts</option>
          {accOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {tab === 'spending' && (
          <>
            <select className="select sm" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="all">All months</option>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)} {m.slice(0, 4)}</option>)}
            </select>
            <select className="select sm" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="all">All categories</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </>
        )}
        {tab === 'loans' && (
          <select className="select sm" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="open">Open</option>
            <option value="balanced">Balanced</option>
            <option value="all">All</option>
          </select>
        )}
      </div>


      {phone && tab === 'spending' && (
        <>
          <div className="day-sum"><span>{txns.length} entries</span><span className="num">in {money(totalIn)} · out {money(totalOut)}</span></div>
          <DayList rows={txns} dateOf={(t) => t.date} empty="No entries match these filters." onOpen={(t) => !isAuto(t) && setEditingTxn(t)} render={(t) => (
            <>
              <CategoryIcon category={t.category} />
              <span className="day-main"><span className="day-title">{t.description}{isAuto(t) && <span className="badge auto-badge">Auto</span>}</span><span className="day-sub">{nameOf(t.accountId)} · {t.category}</span></span>
              <span className={`num day-amt ${t.amount > 0 ? 'pos' : ''}`}>{money(t.amount, { sign: true })}</span>
            </>
          )} />
        </>
      )}
      {phone && tab === 'loans' && (
        <DayList rows={loans} dateOf={(l) => l.date} empty="No loans match these filters." onOpen={setEditingLoan} render={(l) => (
          <>
            <span className="day-main"><span className="day-title row" style={{ gap: 6 }}><AccountChip id={l.borrowerId} /> <ArrowRight size={12} className="faint" /> <AccountChip id={l.lenderId} /></span><span className="day-sub">{l.reason || 'No reason'} · {l.status === 'balanced' ? 'Paid back' : 'Open'}</span></span>
            <span className="num day-amt" style={{ color: outstanding(l) > 0 ? 'var(--warn)' : 'var(--ink-3)' }}>{money(outstanding(l) || l.amount)}</span>
          </>
        )} />
      )}
      {phone && tab === 'repayments' && (
        <DayList rows={reps} dateOf={(r) => r.date} empty="No repayments yet. They appear here when you mark loans balanced." render={(r) => (
          <>
            <span className="day-main"><span className="day-title row" style={{ gap: 6 }}><AccountChip id={r.fromId} /> <ArrowRight size={12} className="faint" /> <AccountChip id={r.toId} /></span>{r.note && <span className="day-sub">{r.note}</span>}</span>
            <span className="num day-amt">{money(r.amount)}</span>
          </>
        )} />
      )}

      {!phone && tab === 'spending' && (
        <KTable
          ariaLabel="Spending and income"
          rows={txns}
          getId={(t) => t.id}
          numbered
          fixed
          minWidth={760}
          pageSize={50}
          initialSort={{ id: 'date', desc: true }}
          hasFooter
          empty="No entries match these filters."
          columns={[
            { id: 'date', header: 'Date', width: 132, edit: true, sort: (t) => t.date, cell: (t) => isAuto(t) ? <span className="cell-ro">{new Date(t.date + 'T12:00:00').toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' })}</span> : <Cell type="date" value={t.date} onCommit={(v) => v && editTxn(t.id, { date: v })} />, footer: `${txns.length} rows · in ${money(totalIn)} · out ${money(totalOut)}`, footerSpan: 3 },
            { id: 'description', header: 'Description', edit: true, sort: (t) => t.description.toLowerCase(), cell: (t) => isAuto(t) ? <span className="cell-ro" title="Added by Kashalo when the money moved">{t.description} <span className="badge auto-badge">Auto</span></span> : <Cell value={t.description} onCommit={(v) => editTxn(t.id, { description: v })} /> },
            { id: 'account', header: 'Account', width: 160, edit: true, sort: (t) => nameOf(t.accountId), cell: (t) => isAuto(t) ? <span className="cell-ro">{nameOf(t.accountId)}</span> : <AccountCell value={t.accountId} options={accOptions} onCommit={(v) => editTxn(t.id, { accountId: v })} /> },
            { id: 'category', header: 'Category', width: 150, edit: true, sort: (t) => t.category, cell: (t) => isAuto(t) ? <span className="cell-ro muted">{t.category}</span> : <SelectCell value={t.category} options={CATEGORIES.map((c) => ({ value: c, label: c }))} onCommit={(v) => editTxn(t.id, { category: v, kind: v === 'Transfer' ? 'transfer' : t.amount < 0 ? 'expense' : 'income' })} /> },
            { id: 'amount', header: 'Amount', width: 120, align: 'right', edit: true, sort: (t) => t.amount, cell: (t) => isAuto(t) ? <span className={`cell-ro num r ${t.amount > 0 ? 'pos' : ''}`}>{money(t.amount, { sign: true })}</span> : <Cell type="number" align="r" value={t.amount} onCommit={(v) => { const n = Number(v); if (Number.isFinite(n)) editTxn(t.id, { amount: n, kind: t.kind === 'transfer' ? 'transfer' : n < 0 ? 'expense' : 'income' }) }} />, footer: money(totalIn - totalOut, { sign: true }) },
            { id: 'more', header: '', width: 44, cell: (t) => isAuto(t) ? null : <button className="icon-btn" aria-label="Entry details" title="Details" onClick={() => setEditingTxn(t)}><MoreHorizontal size={15} /></button> },
          ]}
        />
      )}

      {!phone && tab === 'loans' && (
        <KTable
          ariaLabel="Loans between accounts"
          rows={loans}
          getId={(l) => l.id}
          numbered
          fixed
          minWidth={820}
          pageSize={50}
          initialSort={{ id: 'date', desc: true }}
          hasFooter
          empty="No loans match these filters."
          columns={[
            { id: 'date', header: 'Borrowed', width: 132, edit: true, sort: (l) => l.date, cell: (l) => <Cell type="date" value={l.date} onCommit={(v) => v && editLoan(l.id, { date: v })} />, footer: `${loans.length} loans`, footerSpan: 3 },
            { id: 'between', header: 'Owed by → to', width: 260, sort: (l) => nameOf(l.borrowerId), cell: (l) => <span className="row" style={{ gap: 6, paddingLeft: 8, minWidth: 0 }}><AccountChip id={l.borrowerId} /> <ArrowRight size={12} className="faint" /> <AccountChip id={l.lenderId} /></span> },
            { id: 'reason', header: 'Reason', edit: true, sort: (l) => l.reason.toLowerCase(), cell: (l) => <Cell value={l.reason} onCommit={(v) => editLoan(l.id, { reason: v })} /> },
            { id: 'out', header: 'Outstanding', width: 120, align: 'right', sort: (l) => outstanding(l), cell: (l) => <span style={{ color: outstanding(l) > 0 ? 'var(--warn)' : 'var(--ink-3)' }}>{money(outstanding(l))}</span>, footer: money(loans.reduce((x, l) => x + outstanding(l), 0)) },
            {
              id: 'status', header: 'Paid back', width: 150, sort: (l) => l.balancedAt ?? '',
              cell: (l) => (
                <Checkbox
                  size="sm"
                  aria-label={`Mark ${nameOf(l.borrowerId)} to ${nameOf(l.lenderId)} balanced`}
                  isSelected={l.status === 'balanced'}
                  onChange={(on) => {
                    if (on) {
                      s.markLoansBalanced([l.id])
                      s.notify(`${nameOf(l.borrowerId)} → ${nameOf(l.lenderId)} marked balanced`, true)
                    } else s.reopenLoan(l.id)
                  }}
                >
                  <Chip variant="caption" color={l.status === 'balanced' ? 'lime' : 'yellow'}>{l.status === 'balanced' ? (l.balancedAt ? prettyDate(l.balancedAt) : 'Paid') : 'Open'}</Chip>
                </Checkbox>
              ),
            },
            { id: 'more', header: '', width: 44, cell: (l) => <button className="icon-btn" aria-label="Loan details" title="Details" onClick={() => setEditingLoan(l)}><MoreHorizontal size={15} /></button> },
          ]}
        />
      )}

      {!phone && tab === 'repayments' && (
        <KTable
          ariaLabel="Repayments"
          rows={reps}
          getId={(r) => r.id}
          numbered
          pageSize={50}
          initialSort={{ id: 'date', desc: true }}
          empty="No repayments yet. They appear here when you mark loans balanced."
          columns={[
            { id: 'date', header: 'Date', width: 132, sort: (r) => r.date, cell: (r) => <span className="faint">{prettyDate(r.date)}</span> },
            { id: 'route', header: 'From → to', sort: (r) => nameOf(r.fromId), cell: (r) => <span className="row" style={{ gap: 6 }}><AccountChip id={r.fromId} /> <ArrowRight size={12} className="faint" /> <AccountChip id={r.toId} /></span> },
            { id: 'note', header: 'Note', cell: (r) => <span className="muted">{r.note ?? ''}</span> },
            { id: 'amount', header: 'Amount', width: 120, align: 'right', sort: (r) => r.amount, cell: (r) => money(r.amount) },
          ]}
        />
      )}
      {adding && (
        <Modal title={adding === 'loan' ? 'New loan between accounts' : 'New entry'} sub={adding === 'loan' ? 'It goes on the Balance page as something to pay back.' : undefined} onClose={() => setAdding(null)}>
          {adding === 'loan' ? <LoanForm onDone={() => setAdding(null)} /> : <EntryForm accountId={acct !== 'all' ? acct : undefined} onDone={() => setAdding(null)} />}
        </Modal>
      )}
      {importing && <ImportSheet accountId={acct !== 'all' ? acct : undefined} onClose={() => setImporting(false)} />}
      {editingTxn && (
        <Modal title="Entry" sub={editingTxn.source && editingTxn.source !== 'manual' ? `Added from your ${editingTxn.source}` : undefined} onClose={() => setEditingTxn(null)}>
          <EntryForm initial={editingTxn} onDone={() => setEditingTxn(null)} />
        </Modal>
      )}
      {editingLoan && (
        <Modal title="Loan between accounts" sub={editingLoan.source !== 'manual' ? `Added from your ${editingLoan.source}` : undefined} onClose={() => setEditingLoan(null)}>
          <LoanForm initial={editingLoan} onDone={() => setEditingLoan(null)} />
        </Modal>
      )}
    </>
  )
}
