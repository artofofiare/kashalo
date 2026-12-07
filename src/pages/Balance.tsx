import { useState } from 'react'
import { ArrowRight, Check, CheckCheck } from 'lucide-react'
import { useStore } from '../lib/store'
import { openLoans, outstanding, pairwiseTransfers, simplifiedTransfers, type TransferSuggestion } from '../lib/finance'
import { daysBetween, money, prettyDate, todayISO } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { Scale } from '../components/charts'
import { AccountChip, AskKash, Empty, Seg, SourceBadge, useAccountName } from '../components/ui'

function TransferRow({ t, onSent, showLoans }: { t: TransferSuggestion; onSent?: (amount: number) => void; showLoans?: boolean }) {
  const loans = useStore((s) => s.loans)
  const nameOf = useAccountName()
  const [amount, setAmount] = useState(String(t.amount))
  const [editing, setEditing] = useState(false)
  const covered = loans.filter((l) => t.loanIds.includes(l.id))
  return (
    <div className="transfer" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
      <div className="row" style={{ gap: 14 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="eyebrow" style={{ marginBottom: 6 }}>Send</div>
          <div className="row" style={{ gap: 8 }}>
            <AccountChip id={t.fromId} /> <ArrowRight size={15} className="arrow" /> <AccountChip id={t.toId} />
          </div>
        </div>
        {editing ? (
          <input className="input num" style={{ width: 120, textAlign: 'right' }} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
        ) : (
          <div className="amt num" onDoubleClick={() => onSent && setEditing(true)}>{money(t.amount)}</div>
        )}
        {onSent && (
          <div className="row" style={{ gap: 6 }}>
            {!editing && <button className="btn sm ghost" onClick={() => setEditing(true)}>Sent less</button>}
            <button
              className="btn sm primary"
              onClick={() => {
                const n = Number(amount)
                if (n > 0) onSent(n)
                setEditing(false)
              }}
            >
              <Check size={13} /> Mark sent
            </button>
          </div>
        )}
      </div>
      {showLoans && covered.length > 0 && (
        <div className="small muted" style={{ borderTop: '1px solid var(--line-strong)', paddingTop: 10 }}>
          {covered.map((l) => (
            <div key={l.id} className="row" style={{ gap: 8, padding: '2px 0' }}>
              <span className="faint num" style={{ width: 54 }}>{prettyDate(l.date)}</span>
              <span style={{ flex: 1 }}>{l.reason}</span>
              <span className="faint">{nameOf(l.borrowerId)} owes {nameOf(l.lenderId)}</span>
              <span className="num" style={{ width: 80, textAlign: 'right' }}>{money(outstanding(l))}</span>
            </div>
          ))}
        </div>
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
      <PageHeader title="Balance" sub="What each account owes, and exactly what to send to square things up." placeholder="e.g. I sent 120 from Everyday to Bills" />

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
            <div className="stack">
              {pair.map((t) =>
                t.amount === 0 ? (
                  <div key={t.fromId + t.toId} className="transfer">
                    <AccountChip id={t.fromId} /> and <AccountChip id={t.toId} /> cancel each other out.
                    <span className="spacer" />
                    <button className="btn sm" onClick={() => { s.markLoansBalanced(t.loanIds); s.notify('Netted and balanced', true) }}>Mark balanced</button>
                  </div>
                ) : (
                  <TransferRow
                    key={t.fromId + t.toId}
                    t={t}
                    showLoans
                    onSent={(amount) => {
                      s.settle(t.fromId, t.toId, amount)
                      s.notify(`Recorded ${money(amount)} sent`, true)
                    }}
                  />
                ),
              )}
            </div>
          ) : (
            <div className="stack">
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
              <label className="list-row" key={l.id} style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  onChange={() => {
                    s.markLoansBalanced([l.id])
                    s.notify(`Balanced · ${l.reason}`, true)
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 550 }}>{l.reason}</div>
                  <div className="tiny faint row" style={{ gap: 5 }}>
                    {prettyDate(l.date)} · <AccountChip id={l.borrowerId} muted /> owes <AccountChip id={l.lenderId} muted />
                  </div>
                </div>
                <SourceBadge source={l.source} />
                <span className="num" style={{ fontWeight: 600, width: 80, textAlign: 'right' }}>{money(outstanding(l))}</span>
              </label>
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
          <div className="list">
            {recentRepay.map((r) => (
              <div className="list-row" key={r.id}>
                <span className="faint num small" style={{ width: 60 }}>{prettyDate(r.date)}</span>
                <AccountChip id={r.fromId} /> <ArrowRight size={13} className="arrow" /> <AccountChip id={r.toId} />
                <span className="small muted">{r.note}</span>
                <span className="spacer" />
                <span className="num" style={{ fontWeight: 600 }}>{money(r.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
