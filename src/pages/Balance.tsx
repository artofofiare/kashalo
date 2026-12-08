import { useState } from 'react'
import { ArrowRight, Check, CheckCheck, ChevronDown } from 'lucide-react'
import { AmountSheet } from '../components/forms'
import { useStore } from '../lib/store'
import { openLoans, outstanding, pairwiseTransfers, simplifiedTransfers, type TransferSuggestion } from '../lib/finance'
import { daysBetween, money, prettyDate, todayISO } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { Scale } from '../components/charts'
import { KTable } from '../components/KTable'
import { Checkbox } from '@/components/base/checkbox/checkbox'
import { AccountChip, AskKash, Empty, Seg, SourceBadge, useAccountName } from '../components/ui'

function TransferRow({ t, onSent, showLoans }: { t: TransferSuggestion; onSent?: (amount: number, note?: string) => void; showLoans?: boolean }) {
  const loans = useStore((s) => s.loans)
  const nameOf = useAccountName()
  const [less, setLess] = useState(false)
  const [open, setOpen] = useState(false)
  const covered = loans.filter((l) => t.loanIds.includes(l.id))
  return (
    <div className="xfer">
      <div className="xfer-main">
        <span className="xfer-route"><AccountChip id={t.fromId} /> <ArrowRight size={14} className="arrow" /> <AccountChip id={t.toId} /></span>
        {showLoans && covered.length > 0 && (
          <button className="xfer-why" onClick={() => setOpen(!open)} aria-expanded={open}>
            Pays back {covered.length} loan{covered.length === 1 ? '' : 's'} <ChevronDown size={12} style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
          </button>
        )}
      </div>
      <span className="xfer-amt num">{money(t.amount)}</span>
      {onSent && (
        <span className="row" style={{ gap: 6 }}>
          <button className="btn sm ghost" onClick={() => setLess(true)}>Sent less</button>
          <button className="btn sm primary" onClick={() => onSent(t.amount)}><Check size={13} /> Mark sent</button>
        </span>
      )}
      {open && (
        <div className="xfer-loans">
          {covered.map((l) => (
            <div key={l.id} className="row small" style={{ gap: 8 }}>
              <span className="faint num" style={{ width: 54 }}>{prettyDate(l.date)}</span>
              <span style={{ flex: 1, minWidth: 0 }} className="muted">{l.reason}</span>
              <span className="num">{money(outstanding(l))}</span>
            </div>
          ))}
        </div>
      )}
      {less && onSent && (
        <AmountSheet
          title="Record what you sent"
          sub={<>{nameOf(t.fromId)} → {nameOf(t.toId)} · suggested {money(t.amount)}</>}
          initial={t.amount}
          primary="Mark sent"
          onSave={(n, note) => onSent(n, note)}
          onClose={() => setLess(false)}
        />
      )}
    </div>
  )
}

export function Balance() {
  const s = useStore()
  const [mode, setMode] = useState<'pairwise' | 'simplified'>('pairwise')
  const open = openLoans(s.loans)
  const total = open.reduce((x, l) => x + outstanding(l), 0)
  const pair = pairwiseTransfers(s.loans)
  const simple = simplifiedTransfers(s)
  const today = todayISO()
  const todays = open.filter((l) => l.date === today)
  const oldest = open.reduce((m, l) => (l.date < m ? l.date : m), today)
  const recentRepay = [...s.settlements].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)

  // How lopsided the scale looks: share owed to savings-type accounts vs the rest
  const owedToSavings = open.filter((l) => ['savings', 'investment'].includes(s.accounts.find((a) => a.id === l.lenderId)?.kind ?? '')).reduce((x, l) => x + outstanding(l), 0)

  return (
    <>
      <PageHeader title="Balance" sub="What each account owes, and exactly what to send to square things up." />

      <section className="card">
        <div className="row wrap" style={{ alignItems: 'center', gap: 28 }}>
          <div style={{ width: 200, flex: 'none' }}>
            <Scale owed={owedToSavings * 2 - total} total={total} />
          </div>
          <div style={{ flex: '1 1 320px' }}>
            <div className="eyebrow">Still to balance</div>
            <div className="hero-number num" style={{ marginTop: 8, color: total ? 'var(--ink)' : 'var(--good)' }}>{money(total)}</div>
            <div className="muted" style={{ marginTop: 8 }}>
              {open.length ? (
                <>
                  {open.length} open loan{open.length === 1 ? '' : 's'} across {new Set(open.flatMap((l) => [l.lenderId, l.borrowerId])).size} accounts. Oldest is {daysBetween(oldest, today)} days old.
                  {owedToSavings > 0 && <> {money(owedToSavings)} of it is owed back to savings.</>}
                </>
              ) : (
                'Every account is square. Nicely done.'
              )}
            </div>
            <div style={{ marginTop: 12 }}>
              <AskKash prompt="Walk me through what I need to send to balance everything, and in what order." label="Ask Kash to walk me through it" />
            </div>
            {open.length > 0 && (
              <div className="stat-row" style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--line)' }}>
                <div className="stat"><div className="eyebrow">Open loans</div><div className="v num">{open.length}</div></div>
                <div className="stat"><div className="eyebrow">Owed to savings</div><div className="v num">{money(owedToSavings, { cents: false })}</div></div>
                <div className="stat"><div className="eyebrow">Oldest</div><div className="v num">{daysBetween(oldest, today)} days</div></div>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="grid g-hero section-gap" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="card-head" style={{ alignItems: 'center' }}>
            <h2 className="card-title">Transfers to make</h2>
            <span className="spacer" />
            <Seg value={mode} onChange={setMode} options={[{ value: 'pairwise', label: 'Pair by pair' }, { value: 'simplified', label: 'Fewest transfers' }]} />
          </div>
          <div className="small muted" style={{ marginBottom: 14 }}>
            {mode === 'pairwise'
              ? 'One transfer per pair of accounts, with loans in both directions netted off. Easy to trace back.'
              : 'The smallest number of transfers that squares every account. Money may skip a step, so it lands where it’s owed directly.'}
          </div>
          {open.length === 0 ? (
            <Empty title="All square">There’s nothing to send.</Empty>
          ) : mode === 'pairwise' ? (
            <div className="xfer-list">
              {pair.map((t) =>
                t.amount === 0 ? (
                  <div key={t.fromId + t.toId} className="xfer">
                    <span className="xfer-route"><AccountChip id={t.fromId} /> and <AccountChip id={t.toId} /> cancel each other out.</span>
                    <span />
                    <button className="btn sm" onClick={() => { s.markLoansBalanced(t.loanIds); s.notify('Netted and balanced', true) }}>Mark balanced</button>
                  </div>
                ) : (
                  <TransferRow
                    key={t.fromId + t.toId}
                    t={t}
                    showLoans
                    onSent={(amount, note) => {
                      s.settle(t.fromId, t.toId, amount, note)
                      s.notify(`Recorded ${money(amount)} sent`, true)
                    }}
                  />
                ),
              )}
            </div>
          ) : (
            <div className="xfer-list">
              {simple.map((t) => (
                <TransferRow key={t.fromId + t.toId} t={t} />
              ))}
              <div className="row">
                <span className="small muted">Once you’ve sent all of these, mark everything balanced in one go.</span>
                <span className="spacer" />
                <button
                  className="btn primary"
                  onClick={() => {
                    s.markLoansBalanced(open.map((l) => l.id))
                    s.notify(`All ${open.length} loans balanced`, true)
                  }}
                >
                  <CheckCheck size={15} /> I’ve sent them all
                </button>
              </div>
            </div>
          )}
        </section>
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">End-of-day review</h2>
            <span className="hint">{todays.length} new today</span>
          </div>
          <div className="small muted" style={{ marginBottom: 10 }}>
            Moves from your shared note and statements land here as to-dos. Tick them off once the money is back where it belongs.
          </div>
          <div className="list" style={{ maxHeight: 520, overflowY: 'auto' }}>
            {open.length === 0 && <Empty title="Nothing to review" />}
            {[...open].sort((a, b) => b.date.localeCompare(a.date)).map((l) => (
              <div className="list-row" key={l.id}>
                <Checkbox
                  size="sm"
                  aria-label={`Mark ${l.reason} balanced`}
                  isSelected={false}
                  onChange={() => {
                    s.markLoansBalanced([l.id])
                    s.notify(`Balanced · ${l.reason}`, true)
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>{l.reason}</div>
                  <div className="tiny faint row" style={{ gap: 5 }}>
                    {prettyDate(l.date)} · <AccountChip id={l.borrowerId} muted /> owes <AccountChip id={l.lenderId} muted />
                  </div>
                </div>
                <SourceBadge source={l.source} />
                <span className="num" style={{ fontWeight: 500, width: 80, textAlign: 'right' }}>{money(outstanding(l))}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="card section-gap">
        <div className="card-head">
          <h2 className="card-title">Recent repayments</h2>
          <span className="spacer" />
          <button className="btn sm ghost" onClick={() => s.setPage('ledger')}>All in ledger <ArrowRight size={13} /></button>
        </div>
        {recentRepay.length === 0 ? (
          <Empty title="No repayments yet" />
        ) : (
          <KTable
            ariaLabel="Recent repayments"
            rows={recentRepay}
            getId={(r) => r.id}
            initialSort={{ id: 'date', desc: true }}
            columns={[
              { id: 'date', header: 'Date', width: 96, sort: (r) => r.date, cell: (r) => <span className="faint">{prettyDate(r.date)}</span> },
              { id: 'route', header: 'From → to', cell: (r) => <span className="row" style={{ gap: 6 }}><AccountChip id={r.fromId} /> <ArrowRight size={13} className="arrow" /> <AccountChip id={r.toId} /></span> },
              { id: 'note', header: 'Note', cell: (r) => <span className="muted">{r.note}</span> },
              { id: 'amount', header: 'Amount', width: 120, align: 'right', sort: (r) => r.amount, cell: (r) => money(r.amount) },
            ]}
          />
        )}
      </section>
    </>
  )
}
