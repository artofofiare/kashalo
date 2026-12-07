import { useMemo, useState } from 'react'
import { Download, Plus, Trash2, Search } from 'lucide-react'
import Papa from 'papaparse'
import { useStore } from '../lib/store'
import { outstanding } from '../lib/finance'
import { money, monthKey, monthLabel, todayISO } from '../lib/format'
import { CATEGORIES } from '../lib/categories'
import { PageHeader } from '../components/PageHeader'
import { AccountChip, AskKash, Seg, SourceBadge, useAccountName } from '../components/ui'
import type { Loan, Transaction } from '../lib/types'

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

export function Ledger() {
  const s = useStore()
  const nameOf = useAccountName()
  const [tab, setTab] = useState<Tab>('spending')
  const [acct, setAcct] = useState('all')
  const [month, setMonth] = useState(monthKey(todayISO()))
  const [cat, setCat] = useState('all')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'open' | 'all' | 'balanced'>('open')
  const accOptions = s.accounts.filter((a) => !a.archived).map((a) => ({ value: a.id, label: a.name }))
  const months = useMemo(() => [...new Set(s.transactions.map((t) => monthKey(t.date)))].sort().reverse(), [s.transactions])

  const editTxn = (id: string, patch: Partial<Transaction>) => {
    s.checkpoint()
    s.updateTransaction(id, patch)
  }
  const editLoan = (id: string, patch: Partial<Loan>) => {
    s.checkpoint()
    s.updateLoan(id, patch)
  }

  const txns = s.transactions
    .filter((t) => (acct === 'all' || t.accountId === acct) && (month === 'all' || monthKey(t.date) === month) && (cat === 'all' || t.category === cat) && (!q || t.description.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.date.localeCompare(a.date))
  const loans = s.loans
    .filter((l) => (acct === 'all' || l.lenderId === acct || l.borrowerId === acct) && (status === 'all' || l.status === status) && (!q || l.reason.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.date.localeCompare(a.date))
  const reps = s.settlements.filter((x) => acct === 'all' || x.fromId === acct || x.toId === acct).sort((a, b) => b.date.localeCompare(a.date))

  const totalOut = txns.filter((t) => t.amount < 0 && t.kind !== 'transfer').reduce((x, t) => x - t.amount, 0)
  const totalIn = txns.filter((t) => t.amount > 0 && t.kind !== 'transfer').reduce((x, t) => x + t.amount, 0)

  return (
    <>
      <PageHeader title="Ledger" sub="Every entry, editable like a spreadsheet. Changes save as you go." placeholder="e.g. add 12.40 coffee to Everyday" />

      <div className="toolbar">
        <Seg value={tab} onChange={setTab} options={[{ value: 'spending', label: 'Spending & income' }, { value: 'loans', label: 'Loans between accounts' }, { value: 'repayments', label: 'Repayments' }]} />
        <span className="spacer" />
        <div className="row" style={{ gap: 6, background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 10, padding: '0 10px' }}>
          <Search size={14} color="var(--ink-3)" />
          <input className="input" style={{ border: 0, boxShadow: 'none', padding: '7px 0', width: 160 }} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" value={acct} onChange={(e) => setAcct(e.target.value)}>
          <option value="all">All accounts</option>
          {accOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {tab === 'spending' && (
          <>
            <select className="select" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="all">All months</option>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)} {m.slice(0, 4)}</option>)}
            </select>
            <select className="select" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="all">All categories</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </>
        )}
        {tab === 'loans' && (
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="open">Open</option>
            <option value="balanced">Balanced</option>
            <option value="all">All</option>
          </select>
        )}
      </div>

      <div className="row" style={{ marginBottom: 12 }}>
        {tab === 'spending' && (
          <button className="btn primary sm" onClick={() => { s.addTransaction({ date: todayISO(), accountId: acct !== 'all' ? acct : accOptions[0]?.value, amount: -0, description: 'New entry', category: 'Other', kind: 'expense', source: 'manual' }); setMonth(monthKey(todayISO())) }}>
            <Plus size={14} /> Add row
          </button>
        )}
        {tab === 'loans' && accOptions.length > 1 && (
          <button className="btn primary sm" onClick={() => { s.addLoan({ date: todayISO(), lenderId: accOptions[0].value, borrowerId: accOptions[1].value, amount: 0, reason: 'New loan', mode: 'transfer', source: 'manual' }); setStatus('open') }}>
            <Plus size={14} /> Add loan
          </button>
        )}
        <button
          className="btn sm"
          onClick={() =>
            tab === 'spending'
              ? download('kashalo-spending.csv', txns.map((t) => ({ date: t.date, account: nameOf(t.accountId), description: t.description, category: t.category, amount: t.amount })))
              : tab === 'loans'
                ? download('kashalo-loans.csv', loans.map((l) => ({ date: l.date, from: nameOf(l.lenderId), to: nameOf(l.borrowerId), reason: l.reason, mode: l.mode, amount: l.amount, repaid: l.repaid, outstanding: outstanding(l), status: l.status })))
                : download('kashalo-repayments.csv', reps.map((r) => ({ date: r.date, from: nameOf(r.fromId), to: nameOf(r.toId), amount: r.amount, note: r.note ?? '' })))
          }
        >
          <Download size={14} /> Export CSV
        </button>
        <span className="spacer" />
        {tab === 'loans' && <AskKash prompt="Look at my open loans between accounts and tell me which ones to clear first." label="Ask Kash what to clear first" />}
        {tab === 'spending' && <AskKash prompt="Where is most of my money going this month, and anything unusual?" label="Ask Kash about this month" />}
      </div>

      {tab === 'spending' && (
        <div className="sheet-wrap">
          <table className="sheet fixed" style={{ minWidth: 860 }}>
            <thead>
              <tr>
                <th className="rownum">#</th>
                <th style={{ width: 132 }}>Date</th>
                <th style={{ width: 160 }}>Account</th>
                <th>Description</th>
                <th style={{ width: 150 }}>Category</th>
                <th className="r" style={{ width: 120 }}>Amount</th>
                <th style={{ width: 90 }}>Source</th>
                <th style={{ width: 40 }} />
              </tr>
            </thead>
            <tbody>
              {txns.map((t, i) => (
                <tr key={t.id}>
                  <td className="rownum">{i + 1}</td>
                  <td><Cell type="date" value={t.date} onCommit={(v) => v && editTxn(t.id, { date: v })} /></td>
                  <td><SelectCell value={t.accountId} options={accOptions} onCommit={(v) => editTxn(t.id, { accountId: v })} /></td>
                  <td><Cell value={t.description} onCommit={(v) => editTxn(t.id, { description: v })} /></td>
                  <td><SelectCell value={t.category} options={CATEGORIES.map((c) => ({ value: c, label: c }))} onCommit={(v) => editTxn(t.id, { category: v, kind: v === 'Transfer' ? 'transfer' : t.amount < 0 ? 'expense' : 'income' })} /></td>
                  <td><Cell type="number" align="r" value={t.amount} onCommit={(v) => { const n = Number(v); if (Number.isFinite(n)) editTxn(t.id, { amount: n, kind: t.kind === 'transfer' ? 'transfer' : n < 0 ? 'expense' : 'income' }) }} /></td>
                  <td className="static">{t.source && <SourceBadge source={t.source} />}</td>
                  <td><button className="icon-btn" aria-label="Delete row" onClick={() => { s.deleteTransaction(t.id); s.notify('Row deleted', true) }}><Trash2 size={14} /></button></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="rownum" />
                <td className="static" colSpan={4}>{txns.length} rows · in {money(totalIn)} · out {money(totalOut)}</td>
                <td className="static r num">{money(totalIn - totalOut, { sign: true })}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {tab === 'loans' && (
        <div className="sheet-wrap">
          <table className="sheet fixed" style={{ minWidth: 1180 }}>
            <thead>
              <tr>
                <th className="rownum">#</th>
                <th style={{ width: 132 }}>Date</th>
                <th style={{ width: 150 }}>Taken from</th>
                <th style={{ width: 150 }}>Owed by</th>
                <th>Reason</th>
                <th style={{ width: 120 }}>Type</th>
                <th className="r" style={{ width: 105 }}>Amount</th>
                <th className="r" style={{ width: 105 }}>Outstanding</th>
                <th style={{ width: 110 }}>Balanced</th>
                <th style={{ width: 80 }}>Source</th>
                <th style={{ width: 40 }} />
              </tr>
            </thead>
            <tbody>
              {loans.map((l, i) => (
                <tr key={l.id}>
                  <td className="rownum">{i + 1}</td>
                  <td><Cell type="date" value={l.date} onCommit={(v) => v && editLoan(l.id, { date: v })} /></td>
                  <td><SelectCell value={l.lenderId} options={accOptions} onCommit={(v) => editLoan(l.id, { lenderId: v })} /></td>
                  <td><SelectCell value={l.borrowerId} options={accOptions} onCommit={(v) => editLoan(l.id, { borrowerId: v })} /></td>
                  <td><Cell value={l.reason} onCommit={(v) => editLoan(l.id, { reason: v })} /></td>
                  <td><SelectCell value={l.mode} options={[{ value: 'transfer', label: 'Money moved' }, { value: 'covered', label: 'Covered a cost' }]} onCommit={(v) => editLoan(l.id, { mode: v as Loan['mode'] })} /></td>
                  <td><Cell type="number" align="r" value={l.amount} onCommit={(v) => { const n = Math.abs(Number(v)); if (Number.isFinite(n)) editLoan(l.id, { amount: n }) }} /></td>
                  <td className="static r num" style={{ color: outstanding(l) > 0 ? 'var(--warn)' : 'var(--ink-3)', fontWeight: 600 }}>{money(outstanding(l))}</td>
                  <td className="static">
                    <label className="row small" style={{ gap: 6, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={l.status === 'balanced'}
                        onChange={(e) => {
                          if (e.target.checked) {
                            s.markLoansBalanced([l.id])
                            s.notify(`${nameOf(l.borrowerId)} → ${nameOf(l.lenderId)} marked balanced`, true)
                          } else s.reopenLoan(l.id)
                        }}
                      />
                      {l.status === 'balanced' ? <span className="badge good">Balanced</span> : <span className="badge warn">Open</span>}
                    </label>
                  </td>
                  <td className="static"><SourceBadge source={l.source} /></td>
                  <td><button className="icon-btn" aria-label="Delete loan" onClick={() => { s.deleteLoan(l.id); s.notify('Loan deleted', true) }}><Trash2 size={14} /></button></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="rownum" />
                <td className="static" colSpan={6}>{loans.length} loans</td>
                <td className="static r num">{money(loans.reduce((x, l) => x + outstanding(l), 0))}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {tab === 'repayments' && (
        <div className="sheet-wrap">
          <table className="sheet">
            <thead>
              <tr>
                <th className="rownum">#</th>
                <th style={{ width: 132 }}>Date</th>
                <th>Sent from</th>
                <th>Sent to</th>
                <th>Note</th>
                <th className="r" style={{ width: 120 }}>Amount</th>
                <th className="r" style={{ width: 120 }}>Loans cleared</th>
              </tr>
            </thead>
            <tbody>
              {reps.map((r, i) => (
                <tr key={r.id}>
                  <td className="rownum">{i + 1}</td>
                  <td className="static num">{r.date}</td>
                  <td className="static"><AccountChip id={r.fromId} /></td>
                  <td className="static"><AccountChip id={r.toId} /></td>
                  <td className="static muted">{r.note ?? ''}</td>
                  <td className="static r num" style={{ fontWeight: 600 }}>{money(r.amount)}</td>
                  <td className="static r num">{r.loanIds.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
