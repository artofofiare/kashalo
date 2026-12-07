import { useMemo, useState } from 'react'
import { ArrowRight, ChevronRight, Plus, Sparkles } from 'lucide-react'
import { useStore } from '../lib/store'
import { useChat } from '../ai/chat'
import { balances, cumulativeSpending, dailySpending, monthlyCashflow, netWorth, netWorthSeries, openLoans, outstanding, pairwiseTransfers, spendingByCategory } from '../lib/finance'
import { addDays, monthKey, money, monthLabel, prettyDate, todayISO } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { CashflowChart, CategoryDonut, NetWorthChart, SpendPaceChart } from '../components/charts'
import { AccountChip, AskKash, Empty, useThemeColors } from '../components/ui'
import { CategoryIcon, categoryColor } from '../components/categoryIcon'
import type { Page } from '../lib/types'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

const RANGES = [
  { id: '1M', days: 30, step: 1 },
  { id: '3M', days: 90, step: 2 },
  { id: '6M', days: 180, step: 3 },
  { id: 'YTD', days: -1, step: 2 },
  { id: '1Y', days: 365, step: 4 },
] as const
type RangeId = (typeof RANGES)[number]['id']

function CardLabel({ children, to }: { children: string; to?: Page }) {
  const setPage = useStore((s) => s.setPage)
  if (!to) return <h2 className="card-title">{children}</h2>
  return (
    <h2 className="card-title">
      <button className="card-title link" onClick={() => setPage(to)}>
        {children}
        <ChevronRight size={12} className="chev" />
      </button>
    </h2>
  )
}

/** Resolves var(--series-n) to a real colour for SVG fills. */
function useResolve() {
  const c = useThemeColors()
  return (v: string) => {
    const m = v.match(/--series-(\d)/)
    return m ? c[`s${m[1]}`] ?? v : c.ink3 ?? v
  }
}

function NetWorthCard() {
  const s = useStore()
  const [range, setRange] = useState<RangeId>('3M')
  const [side, setSide] = useState<'assets' | 'liabilities'>('assets')
  const today = todayISO()
  const r = RANGES.find((x) => x.id === range)!
  const days = r.days === -1 ? Math.max(7, Math.round((Date.now() - new Date(new Date().getFullYear(), 0, 1).getTime()) / 86_400_000)) : r.days
  const series = useMemo(() => netWorthSeries(s, days, r.step), [s, days, r.step])
  const nw = netWorth(s)
  const start = series[0]?.total ?? nw
  const change = nw - start
  const pct = start ? (change / Math.abs(start)) * 100 : 0
  const bal = balances(s)
  const live = s.accounts.filter((a) => !a.archived)
  const assets = live.filter((a) => (bal[a.id] ?? 0) >= 0).sort((a, b) => bal[b.id] - bal[a.id])
  const liabilities = live.filter((a) => (bal[a.id] ?? 0) < 0).sort((a, b) => bal[a.id] - bal[b.id])
  const assetTotal = assets.reduce((x, a) => x + bal[a.id], 0)
  const liabTotal = liabilities.reduce((x, a) => x + -bal[a.id], 0)
  const rows = side === 'assets' ? assets : liabilities
  const sideTotal = side === 'assets' ? assetTotal : liabTotal

  return (
    <section className="card" style={{ paddingBottom: 8 }}>
      <div className="card-head" style={{ marginBottom: 8 }}>
        <CardLabel to="accounts">Net worth</CardLabel>
        <span className="spacer" />
        <button className="plus-btn" title="Add account" aria-label="Add account" onClick={() => s.setPage('accounts')}>
          <Plus size={14} strokeWidth={1.8} />
        </button>
      </div>
      <div className="hero-number num">{money(nw)}</div>
      <div className={`delta ${change >= 0 ? 'up' : 'down'}`} style={{ marginTop: 4 }}>
        {money(change, { sign: true })} ({pct >= 0 ? '+' : ''}{pct.toFixed(2)}%) <span className="faint">· {range === 'YTD' ? 'this year' : `last ${range}`}</span>
      </div>
      <div style={{ marginTop: 10, marginLeft: -20, marginRight: -20, paddingLeft: 0 }}>
        <NetWorthChart data={series} height={190} />
      </div>
      <div className="range" role="tablist" aria-label="Time range">
        {RANGES.map((x) => (
          <button key={x.id} className={x.id === range ? 'on' : ''} onClick={() => setRange(x.id)} role="tab" aria-selected={x.id === range}>{x.id}</button>
        ))}
      </div>

      <div className="underline-tabs" style={{ marginTop: 16, marginLeft: -20, marginRight: -20 }}>
        <button className={side === 'assets' ? 'on' : ''} onClick={() => setSide('assets')}>
          Assets <span className="v num">{money(assetTotal, { cents: false })}</span>
        </button>
        <button className={side === 'liabilities' ? 'on' : ''} onClick={() => setSide('liabilities')}>
          Liabilities <span className="v num">{money(liabTotal, { cents: false })}</span>
        </button>
      </div>
      {rows.length === 0 ? (
        <Empty title={side === 'assets' ? 'No assets yet' : 'No liabilities'}>{side === 'liabilities' ? 'No account is below zero.' : null}</Empty>
      ) : (
        <>
          <div className="stacked-bar" aria-hidden>
            {rows.map((a) => (
              <span key={a.id} style={{ width: `${(Math.abs(bal[a.id]) / (sideTotal || 1)) * 100}%`, background: `var(--series-${a.colorSlot})` }} />
            ))}
          </div>
          <div className="list loose">
            {rows.map((a) => (
              <div key={a.id} className="list-row click" onClick={() => s.setPage('accounts')} style={{ borderTop: 0, borderBottom: '1px solid var(--line)' }}>
                <span className="dot" style={{ background: `var(--series-${a.colorSlot})`, width: 10, height: 10 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="name">{a.name}</div>
                  <div className="tiny faint name">{a.institution}{a.purpose ? ` · ${a.purpose}` : ''}</div>
                </div>
                <span className="tiny faint num">{((Math.abs(bal[a.id]) / (sideTotal || 1)) * 100).toFixed(0)}%</span>
                <span className="num" style={{ width: 96, textAlign: 'right' }}>{money(bal[a.id], { cents: false })}</span>
                <ChevronRight size={14} className="faint" />
              </div>
            ))}
          </div>
        </>
      )}
      <div className="tiny faint" style={{ padding: '10px 0 6px' }}>As of {prettyDate(today, true)} · {money(netWorth(s, addDays(today, -30)), { cents: false })} a month ago</div>
    </section>
  )
}

function SpendCalendarCard() {
  const s = useStore()
  const today = todayISO()
  const month = monthKey(today)
  const days = dailySpending(s, month)
  const total = days.reduce((x, d) => x + d, 0)
  const [y, m] = month.split('-').map(Number)
  const first = (new Date(y, m - 1, 1).getDay() + 6) % 7 // Monday first
  const dayNum = Number(today.slice(8, 10))
  const recent = [...s.transactions].filter((t) => t.date <= today).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
  const monthName = new Date(y, m - 1, 15).toLocaleDateString(undefined, { month: 'long' })

  return (
    <section className="card">
      <div className="card-head">
        <CardLabel to="ledger">{`Spent in ${monthName}`}</CardLabel>
        <span className="spacer" />
        <AskKash prompt="Where did my spending go this month, and what stands out?" label="Explain" />
      </div>
      <div className="grid g-2" style={{ gap: 24 }}>
        <div>
          <div className="big-number num" style={{ marginBottom: 12 }}>{money(total)}</div>
          <div className="cal-head">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
          <div className="cal">
            {Array.from({ length: first }).map((_, i) => <div key={`p${i}`} className="d pad" />)}
            {days.map((v, i) => {
              const d = i + 1
              const cls = d === dayNum ? 'today' : d > dayNum ? 'future' : ''
              return (
                <div key={d} className={`d ${cls}`} title={`${monthName} ${d}: ${money(v)}`}>
                  <span>{d}</span>
                  <span className="v">{d > dayNum ? '' : v ? money(v, { cents: false, compact: true }) : '–'}</span>
                </div>
              )
            })}
          </div>
        </div>
        <div>
          <div className="label" style={{ marginBottom: 10 }}>Recent transactions</div>
          <div className="list">
            {recent.map((t) => (
              <div className="list-row" key={t.id} style={{ opacity: t.kind === 'transfer' ? 0.6 : 1 }}>
                <CategoryIcon category={t.category} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="name small">{t.description}</div>
                  <div className="tiny faint">{prettyDate(t.date)}</div>
                </div>
                <div className={`num small ${t.amount > 0 ? 'amount-pos' : ''}`}>{money(t.amount, { sign: t.amount > 0 })}</div>
              </div>
            ))}
          </div>
          <button className="btn sm caps block" style={{ marginTop: 12 }} onClick={() => s.setPage('ledger')}>See all</button>
        </div>
      </div>
    </section>
  )
}

function BalancePromo() {
  const s = useStore()
  const open = openLoans(s.loans)
  const total = open.reduce((x, l) => x + outstanding(l), 0)
  const all = s.loans.length || 1
  const done = s.loans.length - open.length
  const frac = Math.max(0.04, done / all)
  const R = 17
  const C = 2 * Math.PI * R
  return (
    <button className="promo" onClick={() => s.setPage('balance')}>
      <div className="ring">
        <svg viewBox="0 0 40 40" width="40" height="40">
          <circle cx="20" cy="20" r={R} fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="3" />
          <circle cx="20" cy="20" r={R} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${C * frac} ${C}`} transform="rotate(-90 20 20)" />
        </svg>
        <span>{done}/{s.loans.length}</span>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="t">{open.length ? 'Balance your accounts' : 'Everything is square'}</div>
        <div className="s">{open.length ? `${open.length} open loan${open.length === 1 ? '' : 's'} · ${money(total)} to send back` : 'No account owes another right now'}</div>
      </div>
      <ChevronRight size={16} />
    </button>
  )
}

function ToBalanceCard() {
  const s = useStore()
  const transfers = pairwiseTransfers(s.loans).filter((t) => t.amount > 0)
  return (
    <section className="card">
      <div className="card-head">
        <CardLabel to="balance">To balance</CardLabel>
        <span className="spacer" />
        <button className="plus-btn" title="Ask Kash for a plan" aria-label="Ask Kash for a plan" onClick={() => useChat.getState().send('What do I need to send today to balance everything?')}>
          <Sparkles size={13} strokeWidth={1.7} />
        </button>
      </div>
      {transfers.length === 0 ? (
        <Empty title="All square">Every account is balanced.</Empty>
      ) : (
        <div className="list">
          {transfers.slice(0, 4).map((t) => (
            <div className="list-row" key={t.fromId + t.toId} style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row small" style={{ gap: 5, flexWrap: 'wrap' }}>
                  <AccountChip id={t.fromId} /> <ArrowRight size={12} className="faint" /> <AccountChip id={t.toId} />
                </div>
                <div className="tiny faint">{t.loanIds.length} loan{t.loanIds.length === 1 ? '' : 's'}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="num">{money(t.amount)}</div>
                <button className="btn sm ghost" style={{ height: 22, padding: '0 6px', marginRight: -6, fontSize: 12 }} title="Mark as sent" onClick={() => { s.settle(t.fromId, t.toId, t.amount); s.notify(`Marked ${money(t.amount)} as sent`, true) }}>
                  Mark sent
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function SpendingCard() {
  const s = useStore()
  const { data, prevKey } = cumulativeSpending(s)
  const cur = [...data].reverse().find((d) => d.current !== undefined)?.current ?? 0
  const day = Number(todayISO().slice(8, 10))
  const prevSameDay = data[day - 1]?.previous ?? 0
  const diff = cur - prevSameDay
  const compare = monthLabel(prevKey)
  return (
    <section className="card">
      <div className="card-head">
        <CardLabel to="ledger">Spending</CardLabel>
      </div>
      <div className="small muted">Spent this month</div>
      <div className="big-number num">{money(cur, { cents: false })}</div>
      <div className={`delta ${diff <= 0 ? 'up' : 'down'}`}>
        {money(Math.abs(diff), { cents: false })} {diff <= 0 ? 'less' : 'more'} than this point in {compare}
      </div>
      <div style={{ marginTop: 8 }}>
        <SpendPaceChart data={data} compareLabel={compare} />
      </div>
      <div className="legend" style={{ marginTop: 6 }}>
        <span><i className="solid" /> This month</span>
        <span><i className="dash" /> {compare}</span>
      </div>
    </section>
  )
}

function CategoryCard() {
  const s = useStore()
  const resolve = useResolve()
  const cats = spendingByCategory(s)
  const total = cats.reduce((x, c) => x + c.total, 0)
  const top = cats.slice(0, 5)
  const rest = cats.slice(5).reduce((x, c) => x + c.total, 0)
  const ring = [...top.map((c) => ({ ...c, color: resolve(categoryColor(c.category)) })), ...(rest ? [{ category: 'Everything else', total: rest, color: resolve('var(--ink-3)') }] : [])]
  return (
    <section className="card">
      <div className="card-head">
        <CardLabel>Category breakdown</CardLabel>
      </div>
      {cats.length === 0 ? (
        <Empty title="No spending yet this month" />
      ) : (
        <>
          <CategoryDonut data={ring} total={total} label="Spent this month" />
          <div className="list">
            {top.map((c) => (
              <div key={c.category} className="list-row">
                <CategoryIcon category={c.category} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="name small">{c.category}</div>
                  <div className="tiny faint">{((c.total / (total || 1)) * 100).toFixed(0)}% of spending</div>
                </div>
                <span className="num small">{money(c.total, { cents: false })}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

function Reports() {
  const s = useStore()
  const [months, setMonths] = useState(6)
  const data = monthlyCashflow(s, months)
  const income = data.reduce((x, d) => x + d.income, 0)
  const spend = data.reduce((x, d) => x + d.spending, 0)
  const net = income - spend
  return (
    <div className="grid g-home">
      <section className="card">
        <div className="card-head">
          <CardLabel>Cash flow</CardLabel>
          <span className="spacer" />
          <div className="seg">
            {[3, 6, 12].map((n) => (
              <button key={n} className={n === months ? 'on' : ''} onClick={() => setMonths(n)}>{n} mo</button>
            ))}
          </div>
        </div>
        <div style={{ marginBottom: 12 }}>
          <div>Last {months} months</div>
          <div className="tiny faint">{monthLabel(data[0].key)} – {monthLabel(data[data.length - 1].key)}</div>
        </div>
        <CashflowChart data={data} height={260} />
        <div className="summary-strip">
          <div><div className="k">Total income</div><div className="v num">{money(income, { cents: false })}</div></div>
          <div><div className="k">Total spending</div><div className="v num">{money(-spend, { cents: false })}</div></div>
          <div><div className="k">Net cash flow</div><div className="v num" style={{ color: net >= 0 ? 'var(--good)' : 'var(--bad)' }}>{money(net, { cents: false, sign: true })}</div></div>
          <div><div className="k">Avg net / month</div><div className="v num">{money(net / months, { cents: false, sign: true })}</div></div>
        </div>
        <div className="sheet-wrap" style={{ marginTop: 14, maxHeight: 'none' }}>
          <table className="sheet">
            <thead>
              <tr><th>Month</th><th className="r">Income</th><th className="r">Spending</th><th className="r">Net cash flow</th></tr>
            </thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={d.key}>
                  <td className="static">{new Date(d.key + '-15T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</td>
                  <td className="static r num">{money(d.income, { cents: false })}</td>
                  <td className="static r num">{money(d.spending, { cents: false })}</td>
                  <td className="static r num" style={{ color: d.income - d.spending >= 0 ? 'var(--good)' : 'var(--bad)' }}>{money(d.income - d.spending, { cents: false, sign: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="stack" style={{ gap: 16 }}>
        <CategoryCard />
        <section className="card">
          <div className="card-head"><CardLabel>Ask about your reports</CardLabel></div>
          <div className="stack" style={{ gap: 8 }}>
            <AskKash prompt="Summarise my cash flow over the last six months." label="Summarise my cash flow" />
            <AskKash prompt="Which month did I overspend most, and on what?" label="Which month did I overspend?" />
            <AskKash prompt="How much could I move to savings each month?" label="How much can I save monthly?" />
          </div>
        </section>
      </div>
    </div>
  )
}

export function Overview() {
  const s = useStore()
  const [tab, setTab] = useState<'overview' | 'reports'>('overview')
  const open = openLoans(s.loans)

  return (
    <>
      <PageHeader
        title={greeting()}
        tabs={[{ value: 'overview', label: 'Overview' }, { value: 'reports', label: 'Reports' }]}
        tab={tab}
        onTab={setTab}
        actions={
          <>
            {open.length > 0 && <button className="btn sm dark" onClick={() => s.setPage('balance')}>Balance now</button>}
            <button className="btn sm caps" onClick={() => s.setPage('accounts')}><Plus size={12} /> Account</button>
          </>
        }
      />
      {tab === 'reports' ? (
        <Reports />
      ) : (
        <div className="grid g-home">
          <div className="stack" style={{ gap: 16, minWidth: 0 }}>
            <NetWorthCard />
            <SpendCalendarCard />
          </div>
          <div className="stack" style={{ gap: 16, minWidth: 0 }}>
            <BalancePromo />
            <ToBalanceCard />
            <SpendingCard />
            <CategoryCard />
          </div>
        </div>
      )}
    </>
  )
}
