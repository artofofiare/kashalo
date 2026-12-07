import { useMemo, useState } from 'react'
import { ArrowRight, ArrowUp, ChevronRight, FileSearch, MoreHorizontal, NotebookPen, PieChart, Plus, Scale, Sparkles, Wallet } from 'lucide-react'
import { NotificationBell, SearchBox } from '../components/HomeTop'
import { useStore } from '../lib/store'
import { useChat } from '../ai/chat'
import { balances, cumulativeSpending, dailySpending, monthlyCashflow, netWorth, netWorthSeries, openLoans, pairwiseTransfers, spendingByCategory } from '../lib/finance'
import { addDays, monthKey, money, monthLabel, prettyDate, todayISO } from '../lib/format'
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

type CalView = 'day' | 'week' | 'month'
const isSpend = (t: { amount: number; kind: string }) => t.amount < 0 && t.kind !== 'transfer'

/** Spending by day, week or month. Month is the calendar; week is this week's days; day is today's list. */
function SpendCalendarCard() {
  const s = useStore()
  const [view, setView] = useState<CalView>('month')
  const today = todayISO()
  const month = monthKey(today)
  const [y, m] = month.split('-').map(Number)
  const dayNum = Number(today.slice(8, 10))
  const monthName = new Date(y, m - 1, 15).toLocaleDateString(undefined, { month: 'long' })

  // Month
  const days = dailySpending(s, month)
  const first = (new Date(y, m - 1, 1).getDay() + 6) % 7 // Monday first
  // Week: Monday to Sunday around today
  const monday = addDays(today, -((new Date(today + 'T12:00:00').getDay() + 6) % 7))
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i)
    const txs = s.transactions.filter((t) => t.date === date && isSpend(t))
    return { date, total: txs.reduce((x, t) => x - t.amount, 0), count: txs.length }
  })
  // Day
  const todays = s.transactions.filter((t) => t.date === today).sort((a, b) => a.amount - b.amount)

  const total = view === 'month' ? days.reduce((x, d) => x + d, 0) : view === 'week' ? week.reduce((x, d) => x + d.total, 0) : todays.filter(isSpend).reduce((x, t) => x - t.amount, 0)
  const title = view === 'month' ? `Spent in ${monthName}` : view === 'week' ? 'Spent this week' : 'Spent today'

  return (
    <section className="card">
      <div className="card-head">
        <CardLabel to="ledger">{title}</CardLabel>
        <span className="spacer" />
        <select className="select view-select" value={view} onChange={(e) => setView(e.target.value as CalView)} aria-label="Calendar view">
          <option value="day">Day</option>
          <option value="week">Week</option>
          <option value="month">Month</option>
        </select>
      </div>
      <div className="big-number num" style={{ marginBottom: 14 }}>{money(total)}</div>

      {view === 'month' && (
        <>
          <div className="cal-head">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
          <div className="cal cal-wide">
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
        </>
      )}

      {view === 'week' && (
        <div className="cal cal-week">
          {week.map((d) => {
            const cls = d.date === today ? 'today' : d.date > today ? 'future' : ''
            const label = new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' })
            return (
              <div key={d.date} className={`d ${cls}`} title={`${prettyDate(d.date)}: ${money(d.total)}`}>
                <span>{label} {Number(d.date.slice(8, 10))}</span>
                <span className="v">{d.date > today ? '' : d.total ? money(d.total, { cents: false }) : '–'}</span>
                <span className="c">{d.date > today ? '' : `${d.count} payment${d.count === 1 ? '' : 's'}`}</span>
              </div>
            )
          })}
        </div>
      )}

      {view === 'day' && (
        todays.length === 0 ? (
          <Empty title="Nothing recorded today">Spending you log today shows up here.</Empty>
        ) : (
          <div className="list">
            {todays.map((t) => (
              <div className="list-row" key={t.id} style={{ opacity: t.kind === 'transfer' ? 0.6 : 1 }}>
                <CategoryIcon category={t.category} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="name small">{t.description}</div>
                  <div className="tiny faint">{t.category}</div>
                </div>
                <div className={`num small ${t.amount > 0 ? 'amount-pos' : ''}`}>{money(t.amount, { sign: t.amount > 0 })}</div>
              </div>
            ))}
          </div>
        )
      )}
    </section>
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

const ASKS: { label: string; icon: typeof Scale; prompt: string }[] = [
  { label: 'Plan transfers', icon: Scale, prompt: 'What do I need to send today to balance everything?' },
  { label: 'Read my note', icon: NotebookPen, prompt: 'Read my shared note and turn the new lines into to-dos.' },
  { label: 'Check statement', icon: FileSearch, prompt: 'Check the loaded statement for transfers and costs I never recorded.' },
  { label: 'Where did it go?', icon: PieChart, prompt: 'Where did my spending go this month?' },
]

/** Prompt card at the foot of the soft Home: sends to Kash and opens the full-screen chat. */
function SoftAsk() {
  const [q, setQ] = useState('')
  const setPage = useStore((s) => s.setPage)
  const go = (text: string) => {
    if (!text.trim()) return
    useChat.getState().newChat()
    setPage('new')
    useChat.getState().send(text)
    setQ('')
  }
  return (
    <section className="soft-ask" aria-label="Ask Kash">
      <div className="soft-ask-head">
        <span className="row" style={{ gap: 8 }}><Sparkles size={15} strokeWidth={1.6} /> Kash can record loans, read your note and mark transfers sent</span>
      </div>
      <div className="soft-input">
        <form className="row" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); go(q) }}>
          <Plus size={18} strokeWidth={1.5} className="faint" />
          <span className="soft-divider" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Example: “Bills paid 18.99 for Everyday’s Amazon order”" aria-label="Ask Kash" />
          <button type="submit" className="soft-send" aria-label="Send" disabled={!q.trim()}><ArrowUp size={18} strokeWidth={1.8} /></button>
        </form>
        <div className="soft-pills">
          {ASKS.map((a) => (
            <button key={a.label} className="pill-soft" onClick={() => go(a.prompt)}>
              <a.icon size={16} strokeWidth={1.6} /> {a.label}
            </button>
          ))}
          <button className="pill-soft round" aria-label="More in New" title="Open Kash full screen" onClick={() => setPage('new')}><MoreHorizontal size={16} /></button>
        </div>
      </div>
    </section>
  )
}

function SoftHome() {
  const s = useStore()
  const [tab, setTab] = useState<'overview' | 'reports'>('overview')
  const nw = netWorth(s)
  const nw90 = netWorth(s, addDays(todayISO(), -90))
  const pct = nw90 ? ((nw - nw90) / Math.abs(nw90)) * 100 : 0
  const open = openLoans(s.loans)
  const transfers = pairwiseTransfers(s.loans).filter((t) => t.amount > 0)
  const owed = transfers.reduce((x, t) => x + t.amount, 0)
  const { data, prevKey } = cumulativeSpending(s)
  const spent = [...data].reverse().find((d) => d.current !== undefined)?.current ?? 0
  const prevSame = data[Number(todayISO().slice(8, 10)) - 1]?.previous ?? 0
  const live = s.accounts.filter((a) => !a.archived).length

  const tiles = [
    {
      icon: Wallet, c: 'var(--series-1)', to: 'accounts' as Page, label: 'Net worth',
      body: <><b>{money(nw, { cents: false })}</b> across {live} accounts, {pct >= 0 ? 'up' : 'down'} {Math.abs(pct).toFixed(1)}% in the last three months.</>,
    },
    {
      icon: Scale, c: 'var(--series-2)', to: 'balance' as Page, label: 'To balance',
      body: open.length
        ? <>Send <b>{money(owed, { cents: false })}</b> back in {transfers.length} transfer{transfers.length === 1 ? '' : 's'} to square every account.</>
        : <>Every account is square. Nothing to send back today.</>,
    },
    {
      icon: PieChart, c: 'var(--series-3)', to: 'ledger' as Page, label: 'Spending',
      body: <><b>{money(spent, { cents: false })}</b> spent this month, {money(Math.abs(spent - prevSame), { cents: false })} {spent <= prevSame ? 'less' : 'more'} than this point in {monthLabel(prevKey)}.</>,
    },
  ]

  return (
    <div className="soft">
      <div className="soft-top">
        <SearchBox />
        <div className="row" style={{ justifyContent: 'flex-end', gap: 10 }}>
          <div className="seg soft-seg" role="tablist" aria-label="Home view">
            {(['overview', 'reports'] as const).map((t) => (
              <button key={t} className={t === tab ? 'on' : ''} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t === 'overview' ? 'Overview' : 'Reports'}</button>
            ))}
          </div>
          <NotificationBell />
        </div>
      </div>

      {tab === 'reports' ? (
        <div style={{ marginTop: 28 }}><Reports /></div>
      ) : (
      <>
      <div className="soft-hero">
        <h1><span className="dim">{greeting()}{s.profile?.firstName ? ` ${s.profile.firstName}` : ''},</span> here’s where your money stands.</h1>
      </div>

      <div className="soft-tiles">
        {tiles.map((t) => (
          <button key={t.label} className="soft-tile" onClick={() => s.setPage(t.to)}>
            <span className="soft-icon" style={{ ['--c' as string]: t.c }}><t.icon size={22} strokeWidth={1.6} /></span>
            <span className="soft-text">{t.body}</span>
            <span className="soft-foot">{t.label}</span>
          </button>
        ))}
      </div>

      <SoftAsk />

      <h2 className="soft-h2">The details</h2>
      <div className="grid g-home">
        <div className="stack" style={{ gap: 16, minWidth: 0 }}>
          <NetWorthCard />
          <SpendCalendarCard />
        </div>
        <div className="stack" style={{ gap: 16, minWidth: 0 }}>
          <ToBalanceCard />
          <SpendingCard />
          <CategoryCard />
        </div>
      </div>
      </>
      )}
    </div>
  )
}

export function Overview() {
  return <SoftHome />
}
