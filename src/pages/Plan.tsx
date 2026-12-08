import { useState } from 'react'
import { ArrowRight, Check, CircleDollarSign, Pencil, Sparkles, TriangleAlert, X } from 'lucide-react'
import { AccountLogo } from '../components/BankLogo'
import { labelOf, useStore } from '../lib/store'
import { bucketSummary, floorStatus, openShares, adviseAll, pendingPaybacks, shareKey, splitIncome } from '../lib/plan'
import { balances, outstanding, pairwiseTransfers } from '../lib/finance'
import { CURRENCIES, money, prettyDate, todayISO } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { AccountChip, Empty, Modal, ViewToggle, useView } from '../components/ui'
import { AccountSelect, AmountInput, AmountSheet, ContactAvatar, ContactSelect, Field, FieldRow, FormFooter, NotesInput } from '../components/forms'
import type { Income, Share } from '../lib/types'

/** The Plan page: buckets for this month, the shares still to send, and what buckets owe each other. */
export function PlanPage() {
  const s = useStore()
  const [logging, setLogging] = useState(false)
  const [view, setView] = useView('plan', 'cards')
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
  const rows = bucketSummary(plan, s.accounts, balances(s), s.incomes)
  const thisMonth = rows.reduce((x, r) => x + r.thisMonth, 0)
  const total = rows.reduce((x, r) => x + r.total, 0)
  return (
    <>
      <PageHeader
        title={plan.name}
        sub={`This month ${money(thisMonth, { cents: false })} · Total ${money(total, { cents: false })}`}
        actions={
          <>
            <ViewToggle value={view} onChange={setView} />
            <button className="btn" onClick={() => s.setPlanSetup('build')}><Pencil size={14} /> Edit plan</button>
            <button className="btn primary" onClick={() => setLogging(true)}><CircleDollarSign size={15} /> Log income</button>
          </>
        }
      />

      {view === 'list' ? (
        <section className="card list-card">
          {rows.map(({ bucket: b, color, accounts, thisMonth, toSend, total }) => (
            <div key={b.id} className="lrow plan-lrow" onClick={() => s.setPage('accounts')}>
              <i className="dot" style={{ background: color, justifySelf: 'center' }} />
              <span className="lrow-main">
                <span className="lrow-name">{b.name} <span className="faint" style={{ fontWeight: 400 }}>{b.percent}%</span></span>
                <span className="lrow-sub">{toSend > 0 ? <span style={{ color: 'var(--warn)' }}>{money(toSend, { cents: false })} to send</span> : `${money(thisMonth, { cents: false })} this month`}</span>
              </span>
              <span className="logo-stack lrow-hide">{accounts.slice(0, 4).map((a) => <AccountLogo key={a.id} account={a} size={22} />)}</span>
              <span className="lrow-end num" style={{ fontSize: 15, color: 'var(--ink)' }}>{money(total, { cents: false })}</span>
              <span />
            </div>
          ))}
        </section>
      ) : (
      <div className="plan-buckets">
        {rows.map(({ bucket: b, color, accounts, thisMonth, placed, toSend, total }) => {
          const floor = floorStatus(b, s)
          return (
            <section key={b.id} className="card plan-bucket" style={{ ['--c' as string]: color }}>
              <div className="row" style={{ gap: 8 }}>
                <i className="vz-swatch" style={{ background: 'var(--c)' }} />
                <b>{b.name}</b>
                <span className="spacer" />
                <span className="plan-pct-tag num">{b.percent}%</span>
              </div>
              <div className="tiny faint plan-for" title={[b.purpose, ...b.usedFor].filter(Boolean).join(' · ')}>{b.purpose || b.usedFor.join(', ') || 'No purpose yet'}</div>
              <div className="plan-figs">
                <div><span className="k">This month</span><span className="num">{money(thisMonth, { cents: false })}</span></div>
                <div><span className="k">Total</span><span className="num">{money(total, { cents: false })}</span></div>
              </div>
              {thisMonth > 0 && (
                <>
                  <div className="plan-meter" aria-label={`${money(placed)} placed of ${money(thisMonth)}`}><span style={{ width: `${Math.min(100, (placed / thisMonth) * 100)}%` }} /></div>
                  <div className="row tiny" style={{ gap: 6 }}>
                    <span className="faint">{money(placed, { cents: false })} placed</span>
                    <span className="spacer" />
                    {toSend > 0 && <span style={{ color: 'var(--warn)' }}>{money(toSend, { cents: false })} to send</span>}
                  </div>
                </>
              )}
              <div className="plan-banks">
                {accounts.length ? accounts.map((a) => <span key={a.id} className="plan-bank"><AccountLogo account={a} size={16} />{a.name}</span>) : <span className="tiny faint">No account yet</span>}
              </div>
              {floor && !floor.ok && (
                <div className="plan-warn tiny"><TriangleAlert size={12} /> Under {b.floorMonths} months of essentials ({money(floor.need, { cents: false })})</div>
              )}
            </section>
          )
        })}
      </div>
      )}

      <section className="card" style={{ marginTop: 16 }}>
        <SendList />
        <RecentIncome />
      </section>

      {logging && <LogIncome onClose={() => setLogging(false)} />}
    </>
  )
}

/**
 * One list of everything to send: income shares (already netted against loans between the same
 * two accounts) and loan paybacks that no share covers.
 */
export function useSendItems() {
  const s = useStore()
  const advice = adviseAll(s.incomes, s.loans)
  const shares = openShares(s.incomes)
    .map(({ income, share }) => ({ income, share, adv: advice.get(shareKey(income.id, share.bucketId)) }))
    .filter((x) => x.adv)
  const paybacks = pendingPaybacks(pairwiseTransfers(s.loans).filter((t) => t.amount > 0), s.incomes, s.loans)
  const total = shares.reduce((x, i) => x + i.adv!.send, 0) + paybacks.reduce((x, t) => x + t.amount, 0)
  return { shares, paybacks, total, count: shares.length + paybacks.length }
}

function SendList({ compact }: { compact?: boolean }) {
  const s = useStore()
  const { shares, paybacks, total, count } = useSendItems()
  const limit = compact ? 4 : Infinity
  return (
    <>
      <div className="card-head">
        {compact ? <h2 className="card-title"><button className="card-title link" onClick={() => s.setPage(s.plan ? 'plan' : 'balance')}>To send <ArrowRight size={12} className="chev" /></button></h2> : <h2 className="card-title">To send</h2>}
        <span className="spacer" />
        <span className="hint">{count ? `${count} transfer${count === 1 ? '' : 's'}` : 'All square'}</span>
      </div>
      {count === 0 ? (
        compact ? <div className="small muted">Nothing to send. Every account is where it should be.</div> : <Empty title="Nothing to send">Log income and Kashalo splits it by your plan.</Empty>
      ) : (
        <>
          {compact && <div className="vz-number num" style={{ fontSize: 22, marginBottom: 6 }}>{money(total, { cents: false })}</div>}
          <div className="list">
            {shares.slice(0, limit).map(({ income, share }) => <SendRow key={income.id + share.bucketId} income={income} share={share} compact={compact} />)}
            {paybacks.slice(0, Math.max(0, limit - shares.length)).map((t) => (
              <div key={t.fromId + t.toId} className="list-row plan-send">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row small" style={{ gap: 5, flexWrap: 'wrap' }}>
                    {!compact && <>Send <b className="num">{money(t.amount)}</b></>} <AccountChip id={t.fromId} /> <ArrowRight size={12} className="faint" /> <AccountChip id={t.toId} />
                  </div>
                  <div className="tiny faint">Pays back {t.loanIds.length} loan{t.loanIds.length === 1 ? '' : 's'}</div>
                </div>
                {compact && <b className="num small">{money(t.amount, { cents: false })}</b>}
                <button className={`btn sm ${compact ? 'ghost' : 'primary'}`} onClick={() => { s.settle(t.fromId, t.toId, t.amount); s.notify(`Marked ${money(t.amount)} as sent`, true) }}><Check size={13} />{compact ? '' : ' Sent'}</button>
              </div>
            ))}
          </div>
          {compact && count > limit && <button className="link small" style={{ marginTop: 8 }} onClick={() => s.setPage(s.plan ? 'plan' : 'balance')}>See all {count}</button>}
        </>
      )}
    </>
  )
}

function SendRow({ income, share, compact }: { income: Income; share: Share; compact?: boolean }) {
  const s = useStore()
  const [part, setPart] = useState(false)
  const bucket = s.plan?.buckets.find((b) => b.id === share.bucketId)
  const adv = adviseAll(s.incomes, s.loans).get(shareKey(income.id, share.bucketId))
  if (!bucket || !adv) return null
  const from = income.accountId
  const to = share.toAccountId
  const nameOf = (id: string) => labelOf(s, id)
  const sent = () => { s.markShare(income.id, share.bucketId, 'sent'); s.notify(`${bucket.name} share sent to ${nameOf(to)}`, true) }
  if (compact) {
    return (
      <div className="list-row plan-send">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row small" style={{ gap: 5, flexWrap: 'wrap' }}><AccountChip id={from} /> <ArrowRight size={12} className="faint" /> <AccountChip id={to} /></div>
          <div className="tiny faint">{bucket.name} share of income</div>
        </div>
        <b className="num small">{money(adv.send, { cents: false })}</b>
        <button className="btn sm ghost" aria-label="Mark sent" title="Mark sent" onClick={sent}><Check size={13} /></button>
      </div>
    )
  }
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
      <div className="row" style={{ gap: 4 }}>
        <button className="btn sm primary" onClick={sent}><Check size={13} /> Sent</button>
        <button className="btn sm ghost" onClick={() => setPart(true)}>Part</button>
        <button className="btn sm ghost" title={`Leave it in ${nameOf(from)}`} onClick={() => { s.markShare(income.id, share.bucketId, 'kept', { note: `Kept in ${nameOf(from)}` }); s.notify(`${bucket.name} share kept in ${nameOf(from)}`, true) }}>Keep</button>
      </div>
      {part && (
        <AmountSheet
          title="Record part of the share"
          sub={<>{nameOf(from)} → {nameOf(to)} · {money(adv.send)} to send</>}
          initial={adv.send}
          primary="Save"
          onSave={(n, note) => { s.markShare(income.id, share.bucketId, 'part', { amount: n, note }); s.notify(`${money(n)} of the ${bucket.name} share sent`, true) }}
          onClose={() => setPart(false)}
        />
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
        <div key={i.id} className="row small recent-inc">
          <span className="faint" style={{ width: 64 }}>{prettyDate(i.date)}</span>
          <AccountChip id={i.accountId} />
          <span className="muted row" style={{ gap: 6, overflow: 'hidden', whiteSpace: 'nowrap', flex: 1, minWidth: 0 }} title={i.note}>
            {i.contactId && <ContactAvatar contact={s.contacts.find((c) => c.id === i.contactId)} size={18} />}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.contacts.find((c) => c.id === i.contactId)?.name ?? i.note?.split('\n')[0]}</span>
          </span>
          <span className="num">{money(i.amount)}</span>
          {i.original && <span className="tiny faint num">{CURRENCIES[i.original.currency]?.symbol ?? i.original.currency}{i.original.amount.toLocaleString()}</span>}
          <button className="icon-btn" aria-label="Remove this income" title="Remove (you can undo)" onClick={() => { s.deleteIncome(i.id); s.notify('Income removed', true) }}><X size={14} /></button>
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
  const [contactId, setContactId] = useState<string | undefined>()
  const [notes, setNotes] = useState('')
  const foreign = currency !== s.currency
  const raw = Number(amount.replace(/,/g, ''))
  const r = Number(rate)
  const base = foreign ? (r > 0 ? raw / r : 0) : raw
  const preview = s.plan && base > 0 ? splitIncome(s.plan, +base.toFixed(2), accountId) : []
  const currencies = [...new Set([s.currency, ...(s.fx ? [s.fx.currency] : []), ...Object.keys(CURRENCIES)])]
  const save = () => {
    if (!(base > 0) || !accountId) return
    if (foreign) s.setFx({ currency, rate: r })
    const inc = s.logIncome({ amount: +base.toFixed(2), accountId, date, contactId, note: notes.trim() || undefined, original: foreign ? { amount: raw, currency, rate: r } : undefined })
    if (inc) s.notify(`${money(inc.amount)} split into ${inc.shares.length} shares · ${inc.shares.filter((x) => x.status === 'todo').length} to send`, true)
    onClose()
  }
  return (
    <Modal title="Log income" onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); save() }}>
        <FieldRow>
          <Field label="Amount" help={foreign && r > 0 && raw > 0 ? `${money(base)} in ${s.currency}` : undefined}>
            <AmountInput value={amount} onChange={setAmount} currency={currency} currencies={currencies} onCurrency={(c) => { setCurrency(c); if (s.fx?.currency === c) setRate(String(s.fx.rate)) }} autoFocus />
          </Field>
          <Field label="Date"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </FieldRow>
        {foreign && (
          <Field label={`Rate · ${currency} per 1 ${s.currency}`}>
            <input className="input num" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="e.g. 1400" />
          </Field>
        )}
        <FieldRow>
          <Field label="Came into"><AccountSelect value={accountId} onChange={setAccountId} label="Came into" /></Field>
          <Field label="Contact"><ContactSelect value={contactId} onChange={setContactId} placeholder="Who paid you?" /></Field>
        </FieldRow>
        {preview.length > 0 && (
          <div className="plan-preview">
            {preview.map((p) => {
              const b = s.plan!.buckets.find((x) => x.id === p.bucketId)!
              return (
                <div key={p.bucketId} className="row small" style={{ gap: 8 }}>
                  <span style={{ width: 110 }}>{b.name} <span className="faint">{b.percent}%</span></span>
                  <b className="num" style={{ width: 90 }}>{money(p.amount)}</b>
                  <span className="faint tiny">{p.status === 'kept' ? `stays in ${labelOf(s, accountId)}` : `send to ${labelOf(s, p.toAccountId)}`}</span>
                </div>
              )
            })}
          </div>
        )}
        <Field label="Notes" counter={notes ? `${notes.length}/500` : undefined}>
          <NotesInput value={notes} onChange={setNotes} max={500} placeholder="Anything to remember about this money: invoice number, what it was for…" />
        </Field>
        <FormFooter
          secondary={<button type="button" className="btn" onClick={onClose}>Cancel</button>}
          primary={<button className="btn primary" disabled={!(base > 0) || !accountId}>Split it</button>}
        />
      </form>
    </Modal>
  )
}

/** Home's one transfers card: income shares and loan paybacks together, with how much borrowed money is back. */
export function ToSendCard() {
  const s = useStore()
  const open = s.loans.reduce((x, l) => x + outstanding(l), 0)
  const settled = s.loans.reduce((x, l) => x + Math.min(l.amount, l.repaid), 0)
  const back = open + settled ? (settled / (open + settled)) * 100 : 100
  return (
    <section className="card">
      <SendList compact />
      {open + settled > 0 && (
        <div className="send-back">
          <div className="plan-meter"><span style={{ width: `${back}%`, background: 'var(--good)' }} /></div>
          <span className="tiny faint">{back.toFixed(0)}% of borrowed money is back · {money(open, { cents: false })} still out</span>
        </div>
      )}
      {!s.plan && (
        <div className="vz-stage-nudge">
          <span style={{ flex: 1 }}>Split every income by percentages, like 50 / 20 / 15 / 15.</span>
          <button className="btn sm ghost" onClick={() => s.setPlanSetup('choose')}>Choose a plan</button>
        </div>
      )}
    </section>
  )
}
