import { useState } from 'react'
import { ArrowRight, Check, CircleDollarSign, Pencil, Sparkles, TriangleAlert, Undo2 } from 'lucide-react'
import { useStore } from '../lib/store'
import { accountNames, bucketDebts, bucketPeriod, floorStatus, openShares, adviseAll, shareKey, splitIncome } from '../lib/plan'
import { CURRENCIES, money, monthKey, prettyDate, todayISO } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { AccountChip, AskKash, Empty, Field, Modal } from '../components/ui'
import { Chip } from '@/components/base/badges/chip'
import type { Income, Share } from '../lib/types'

/** The Plan page: buckets for this month, the shares still to send, and what buckets owe each other. */
export function PlanPage() {
  const s = useStore()
  const [logging, setLogging] = useState(false)
  const plan = s.plan
  if (!plan) {
    return (
      <>
        <PageHeader title="Plan" sub="Split every income by percentages and know where each share goes." />
        <section className="card plan-empty">
          <CircleDollarSign size={28} strokeWidth={1.4} />
          <h2 className="card-title" style={{ fontSize: 16 }}>Choose how your income is divided</h2>
          <p className="small muted">Pick a ready plan like 50 / 30 / 20, build your own, or let Kash suggest one. Then each time money comes in, Kashalo splits it and reminds you where to send each share.</p>
          <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
            <button className="btn primary" onClick={() => s.setPlanSetup('choose')}>Choose your plan</button>
            <button className="btn" onClick={() => s.setPlanSetup('kash')}><Sparkles size={14} /> Ask Kash to recommend</button>
          </div>
        </section>
      </>
    )
  }
  const month = monthKey(todayISO())
  const rows = bucketPeriod(plan, s.incomes, month)
  const todos = openShares(s.incomes)
  const debts = bucketDebts(plan, s.loans)
  const monthIncome = s.incomes.filter((i) => monthKey(i.date) === month).reduce((x, i) => x + i.amount, 0)
  return (
    <>
      <PageHeader
        title={plan.name}
        sub={`${plan.buckets.map((b) => `${b.name} ${b.percent}%`).join(' · ')}${monthIncome ? ` · ${money(monthIncome, { cents: false })} in this month` : ''}`}
        actions={
          <>
            <button className="btn sm" onClick={() => s.setPlanSetup('build')}><Pencil size={13} /> Edit plan</button>
            <button className="btn sm primary" onClick={() => setLogging(true)}><CircleDollarSign size={14} /> Log income</button>
          </>
        }
      />

      <div className="plan-buckets">
        {rows.map(({ bucket: b, share, done, toSend }, i) => {
          const floor = floorStatus(b, s)
          return (
            <section key={b.id} className="card plan-bucket" style={{ ['--c' as string]: `var(--series-${(i % 6) + 1})` }}>
              <div className="row" style={{ gap: 8 }}>
                <i className="vz-swatch" style={{ background: 'var(--c)' }} />
                <b>{b.name}</b>
                <span className="spacer" />
                <span className="plan-pct-tag num">{b.percent}%</span>
              </div>
              <div className="tiny faint plan-for" title={[b.purpose, ...b.usedFor].filter(Boolean).join(' · ')}>{b.usedFor.length ? b.usedFor.join(', ') : b.purpose || 'No purpose yet'}</div>
              <div className="plan-figure num">{money(share, { cents: false })}</div>
              <div className="plan-meter" aria-label={`${money(done)} placed of ${money(share)}`}><span style={{ width: `${share ? Math.min(100, (done / share) * 100) : 0}%` }} /></div>
              <div className="row tiny" style={{ gap: 6 }}>
                <span className="faint">{share ? `${money(done, { cents: false })} placed` : 'No income yet this month'}</span>
                <span className="spacer" />
                {toSend > 0 && <span style={{ color: 'var(--warn)' }}>{money(toSend, { cents: false })} to send</span>}
              </div>
              {b.split && share > 0 && <div className="tiny faint">{b.split.map((x) => `${x.label} ${money((share * x.percent) / 100, { cents: false })}`).join(' · ')}</div>}
              <div className="tiny faint">{b.accountIds.length ? accountNames(s.accounts, b.accountIds) : <button className="link" onClick={() => s.setPlanSetup('build')}>Pick its account</button>}</div>
              {floor && !floor.ok && (
                <div className="plan-warn tiny"><TriangleAlert size={12} /> {money(floor.have, { cents: false })} is under {b.floorMonths} months of essentials ({money(floor.need, { cents: false })})</div>
              )}
            </section>
          )
        })}
      </div>

      <div className="grid g-home" style={{ marginTop: 16 }}>
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">To send</h2>
            <span className="hint">{todos.length ? `${todos.length} share${todos.length === 1 ? '' : 's'} waiting` : 'All placed'}</span>
          </div>
          {todos.length === 0 ? (
            <Empty title={s.incomes.length ? 'Every share is where it belongs' : 'No income logged yet'}>{s.incomes.length ? null : 'Log income and Kashalo splits it by your plan.'}</Empty>
          ) : (
            <div className="list">{todos.map(({ income, share }) => <SendRow key={income.id + share.bucketId} income={income} share={share} />)}</div>
          )}
          <RecentIncome />
        </section>

        <div className="stack" style={{ gap: 16 }}>
          <section className="card">
            <div className="card-head">
              <h2 className="card-title">Between buckets</h2>
              <span className="hint">Loans, netted per pair</span>
            </div>
            {debts.length === 0 ? (
              <Empty title="No bucket owes another">Loans between accounts in different buckets show up here.</Empty>
            ) : (
              <div className="list">
                {debts.map((d) => (
                  <div key={d.fromBucket + d.toBucket} className="list-row">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="small">{d.fromBucket} <ArrowRight size={11} className="faint" /> {d.toBucket}</div>
                      <div className="tiny faint">{d.loans} loan{d.loans === 1 ? '' : 's'} · {money(d.total, { cents: false })} in all</div>
                    </div>
                    {d.left > 0.005 ? <Chip variant="caption" color="yellow">{money(d.left, { cents: false })} left</Chip> : <Chip variant="caption" color="lime"><Check size={11} /> Paid</Chip>}
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="card">
            <div className="card-head"><h2 className="card-title">Ask Kash</h2></div>
            <div className="stack" style={{ gap: 8 }}>
              <AskKash prompt="What do I still need to send from my last income, and where?" label="What do I still need to send?" />
              <AskKash prompt="Is my plan working? Compare what each bucket got with what I spent from it." label="Is my plan working?" />
            </div>
          </section>
        </div>
      </div>

      {logging && <LogIncome onClose={() => setLogging(false)} />}
    </>
  )
}

function SendRow({ income, share }: { income: Income; share: Share }) {
  const s = useStore()
  const [part, setPart] = useState<string | null>(null)
  const bucket = s.plan?.buckets.find((b) => b.id === share.bucketId)
  const adv = adviseAll(s.incomes, s.loans).get(shareKey(income.id, share.bucketId))
  if (!bucket || !adv) return null
  const from = income.accountId
  const to = share.toAccountId
  const nameOf = (id: string) => s.accounts.find((a) => a.id === id)?.name ?? 'Unknown'
  return (
    <div className="list-row plan-send">
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row small" style={{ gap: 5, flexWrap: 'wrap' }}>
          Send <b className="num">{money(adv.send)}</b> <AccountChip id={from} /> <ArrowRight size={12} className="faint" /> <AccountChip id={to} />
        </div>
        <div className="tiny faint">
          {bucket.name} share of {money(income.amount, { cents: false })} on {prettyDate(income.date)}
          {share.sent > 0 && ` · ${money(share.sent)} already sent`}
          {adv.netted > 0 && ` · ${nameOf(to)} owes ${nameOf(from)} ${money(adv.netted)}, kept back`}
          {adv.netted < 0 && ` · includes ${money(-adv.netted)} ${nameOf(from)} owes ${nameOf(to)}`}
        </div>
      </div>
      {part === null ? (
        <div className="row" style={{ gap: 4 }}>
          <button className="btn sm primary" onClick={() => { s.markShare(income.id, share.bucketId, 'sent'); s.notify(`${bucket.name} share sent to ${nameOf(to)}`, true) }}><Check size={13} /> Sent</button>
          <button className="btn sm ghost" onClick={() => setPart(String(adv.send))}>Part</button>
          <button className="btn sm ghost" title={`Leave it in ${nameOf(from)}`} onClick={() => { s.markShare(income.id, share.bucketId, 'kept', { note: `Kept in ${nameOf(from)}` }); s.notify(`${bucket.name} share kept in ${nameOf(from)}`, true) }}>Keep</button>
        </div>
      ) : (
        <form className="row" style={{ gap: 4 }} onSubmit={(e) => { e.preventDefault(); const n = Number(part); if (n > 0) { s.markShare(income.id, share.bucketId, 'part', { amount: n }); s.notify(`${money(n)} of the ${bucket.name} share sent`, true) } setPart(null) }}>
          <input className="input sm num" style={{ width: 88 }} inputMode="decimal" value={part} onChange={(e) => setPart(e.target.value)} autoFocus aria-label="Amount sent" />
          <button className="btn sm primary">Save</button>
          <button type="button" className="icon-btn" aria-label="Cancel" onClick={() => setPart(null)}><Undo2 size={13} /></button>
        </form>
      )}
    </div>
  )
}

function RecentIncome() {
  const s = useStore()
  const recent = [...s.incomes].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4)
  if (!recent.length) return null
  return (
    <div style={{ marginTop: 14 }}>
      <div className="tiny faint" style={{ marginBottom: 4 }}>Recent income</div>
      {recent.map((i) => (
        <div key={i.id} className="row small" style={{ gap: 8, padding: '5px 0', borderTop: '1px solid var(--line)' }}>
          <span className="faint" style={{ width: 64 }}>{prettyDate(i.date)}</span>
          <AccountChip id={i.accountId} />
          <span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{i.note}</span>
          <span className="num">{money(i.amount)}</span>
          {i.original && <span className="tiny faint num">{CURRENCIES[i.original.currency]?.symbol ?? i.original.currency}{i.original.amount.toLocaleString()}</span>}
          <button className="icon-btn" aria-label="Remove this income" title="Remove (undo-able)" onClick={() => { s.deleteIncome(i.id); s.notify('Income removed', true) }}>×</button>
        </div>
      ))}
    </div>
  )
}

/** Log money that came in: it's split by the plan straight away. */
export function LogIncome({ onClose }: { onClose: () => void }) {
  const s = useStore()
  const live = s.accounts.filter((a) => !a.archived)
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(s.currency)
  const [rate, setRate] = useState(String(s.fx?.rate ?? ''))
  const [accountId, setAccountId] = useState(live[0]?.id ?? '')
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const foreign = currency !== s.currency
  const raw = Number(amount)
  const r = Number(rate)
  const base = foreign ? (r > 0 ? raw / r : 0) : raw
  const preview = s.plan && base > 0 ? splitIncome(s.plan, +base.toFixed(2), accountId) : []
  const save = () => {
    if (!(base > 0) || !accountId) return
    if (foreign) s.setFx({ currency, rate: r })
    const inc = s.logIncome({ amount: +base.toFixed(2), accountId, date, note: note.trim() || undefined, original: foreign ? { amount: raw, currency, rate: r } : undefined })
    if (inc) s.notify(`${money(inc.amount)} split into ${inc.shares.length} shares · ${inc.shares.filter((x) => x.status === 'todo').length} to send`, true)
    onClose()
  }
  return (
    <Modal title="Log income" onClose={onClose}>
      <div className="stack" style={{ gap: 12 }}>
        <div className="grid g-2" style={{ gap: 12 }}>
          <Field label="Amount">
            <div className="row" style={{ gap: 6 }}>
              <select className="select" style={{ width: 92 }} value={currency} onChange={(e) => { setCurrency(e.target.value); if (s.fx?.currency === e.target.value) setRate(String(s.fx.rate)) }} aria-label="Currency">
                {Object.keys(CURRENCIES).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input className="input" style={{ flex: 1 }} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus />
            </div>
          </Field>
          <Field label="Came into">
            <select className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {live.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          {foreign && (
            <Field label="Rate" help={r > 0 && raw > 0 ? `${money(base)} in ${s.currency}` : undefined}>
              <div className="row small" style={{ gap: 6 }}>1 {s.currency} = <input className="input" style={{ flex: 1 }} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="1350" /> {currency}</div>
            </Field>
          )}
          <Field label="Date"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="From (optional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Client payment" /></Field>
        </div>
        {preview.length > 0 && (
          <div className="plan-preview">
            {preview.map((p) => {
              const b = s.plan!.buckets.find((x) => x.id === p.bucketId)!
              return (
                <div key={p.bucketId} className="row small" style={{ gap: 8 }}>
                  <span style={{ width: 96 }}>{b.name} {b.percent}%</span>
                  <b className="num" style={{ width: 90 }}>{money(p.amount)}</b>
                  <span className="faint tiny">{p.status === 'kept' ? `stays in ${s.accounts.find((a) => a.id === accountId)?.name}` : `send to ${s.accounts.find((a) => a.id === p.toAccountId)?.name}`}</span>
                </div>
              )
            })}
          </div>
        )}
        <div className="row"><span className="spacer" /><button className="btn primary" disabled={!(base > 0) || !accountId} onClick={save}>Split it</button></div>
      </div>
    </Modal>
  )
}

/** Small Home card: shares still to send, linking to the Plan page. */
export function ToSendCard() {
  const s = useStore()
  if (!s.plan) {
    return (
      <section className="card">
        <div className="card-head"><h2 className="card-title">Your plan</h2></div>
        <p className="small muted" style={{ margin: '0 0 10px' }}>Split every income by percentages, like 50 / 20 / 15 / 15.</p>
        <button className="btn sm" onClick={() => s.setPlanSetup('choose')}>Choose your plan</button>
      </section>
    )
  }
  const todos = openShares(s.incomes)
  const advice = adviseAll(s.incomes, s.loans)
  const total = todos.reduce((x, t) => x + (advice.get(shareKey(t.income.id, t.share.bucketId))?.send ?? 0), 0)
  return (
    <section className="card">
      <div className="card-head">
        <h2 className="card-title"><button className="card-title link" onClick={() => s.setPage('plan')}>To send <ArrowRight size={12} className="chev" /></button></h2>
        <span className="spacer" />
        <span className="hint">{s.plan.name}</span>
      </div>
      {todos.length === 0 ? (
        <div className="small muted">Every share is placed. <button className="link" onClick={() => s.setPage('plan')}>Log income</button></div>
      ) : (
        <>
          <div className="vz-number num" style={{ fontSize: 22 }}>{money(total, { cents: false })}</div>
          <div className="tiny faint" style={{ marginBottom: 8 }}>{todos.length} share{todos.length === 1 ? '' : 's'} from your income still to move</div>
          <div className="list">
            {todos.slice(0, 3).map(({ income, share }) => {
              const b = s.plan!.buckets.find((x) => x.id === share.bucketId)
              const adv = advice.get(shareKey(income.id, share.bucketId))
              return (
                <div key={income.id + share.bucketId} className="list-row small" style={{ gap: 6 }}>
                  <span style={{ flex: 1, minWidth: 0 }}>{b?.name} <span className="faint">→ {s.accounts.find((a) => a.id === share.toAccountId)?.name}</span></span>
                  <span className="num">{money(adv?.send ?? 0, { cents: false })}</span>
                </div>
              )
            })}
          </div>
        </>
      )}
    </section>
  )
}
