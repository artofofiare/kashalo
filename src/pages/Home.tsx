import { useMemo, useState, type CSSProperties } from 'react'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarClock, ChartNoAxesColumn, Landmark, Scale, Wallet } from 'lucide-react'
import { labelOf, useStore } from '../lib/store'
import { balances, netWorth, netWorthSeries, openLoans, outstanding } from '../lib/finance'
import { bucketSummary } from '../lib/plan'
import { dueLabel, dueWithin } from '../lib/bills'
import { addDays, money, monthKey, monthLabel, prettyDate, todayISO } from '../lib/format'
import { AccountLogo } from '../components/BankLogo'
import { useSendItems } from './Plan'
import { KpiRow, Leaders, Legend, StackedBars, TaskRow, type Kpi, type Leader } from '../components/obsidian'
import { SegPill } from '../components/motion'
import { Empty } from '../components/ui'

type Range = 'week' | 'month' | 'year'
const RANGES: { id: Range; label: string }[] = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
]

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const COLORS = ['var(--orange)', 'var(--purple)', 'var(--green)']

interface Period { label: string; from: string; to: string }

/** The periods the chart and the KPIs are drawn over, oldest first. */
function periodsFor(range: Range, today = todayISO()): Period[] {
  if (range === 'week') {
    return Array.from({ length: 7 }, (_, k) => {
      const d = addDays(today, k - 6)
      return { label: DAY[new Date(d + 'T12:00').getDay()], from: d, to: d }
    })
  }
  if (range === 'month') {
    return Array.from({ length: 5 }, (_, k) => {
      const to = addDays(today, (k - 4) * 7)
      const from = addDays(to, -6)
      return { label: prettyDate(from), from, to }
    })
  }
  return Array.from({ length: 6 }, (_, k) => {
    const d = new Date(today + 'T12:00')
    d.setDate(1)
    d.setMonth(d.getMonth() - (5 - k))
    const key = monthKey(d.toISOString().slice(0, 10))
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    return { label: monthLabel(key).slice(0, 3), from: `${key}-01`, to: `${key}-${String(last).padStart(2, '0')}` }
  })
}

const pct = (now: number, before: number) => (before ? ((now - before) / Math.abs(before)) * 100 : null)

export function Home({ onReports }: { onReports?: () => void }) {
  const s = useStore()
  const [range, setRange] = useState<Range>('week')
  const today = todayISO()
  const fmt0 = (n: number) => money(n, { cents: false })
  const periods = useMemo(() => periodsFor(range, today), [range, today])
  const first = periods[0].from
  const span = Math.round((new Date(today).getTime() - new Date(first).getTime()) / 86_400_000) + 1
  const prevFrom = addDays(first, -span)
  const prevTo = addDays(first, -1)

  const real = s.transactions.filter((t) => t.kind !== 'transfer')
  const inRange = (d: string, a: string, b: string) => d >= a && d <= b
  const spentIn = (a: string, b: string) => real.filter((t) => t.amount < 0 && inRange(t.date, a, b)).reduce((x, t) => x - t.amount, 0)
  const earnedIn = (a: string, b: string) => real.filter((t) => t.amount > 0 && inRange(t.date, a, b)).reduce((x, t) => x + t.amount, 0)

  // Spending per period, split into the three biggest categories and the rest.
  const chart = useMemo(() => {
    const out = real.filter((t) => t.amount < 0 && inRange(t.date, first, today))
    const byCat = new Map<string, number>()
    for (const t of out) byCat.set(t.category, (byCat.get(t.category) ?? 0) - t.amount)
    const top = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c)
    const series = [
      ...top.map((c, i) => ({ key: c, label: c, color: COLORS[i], values: periods.map((p) => out.filter((t) => t.category === c && inRange(t.date, p.from, p.to)).reduce((x, t) => x - t.amount, 0)) })),
      { key: 'other', label: 'Other', color: 'var(--bar-rest)', values: periods.map((p) => out.filter((t) => !top.includes(t.category) && inRange(t.date, p.from, p.to)).reduce((x, t) => x - t.amount, 0)) },
    ].filter((x) => x.values.some((v) => v > 0))
    return series
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.transactions, periods])

  const bal = balances(s)
  const nw = netWorth(s)
  const nwStart = netWorth(s, addDays(first, -1))
  const series = netWorthSeries(s, span, Math.max(1, Math.round(span / 14)))
  const spent = spentIn(first, today)
  const earned = earnedIn(first, today)
  const loans = openLoans(s.loans)
  const owed = loans.reduce((x, l) => x + outstanding(l), 0)
  const sends = useSendItems()

  const kpis: Kpi[] = [
    { key: 'nw', label: 'Net worth', icon: Wallet, value: fmt0(nw), delta: pct(nw, nwStart), spark: series.map((p) => p.total), onOpen: () => s.setPage('accounts') },
    { key: 'out', label: 'Spent', icon: ArrowUpRight, value: fmt0(spent), delta: pct(spent, spentIn(prevFrom, prevTo)), lowerIsBetter: true, spark: periods.map((p) => spentIn(p.from, p.to)), onOpen: () => s.setPage('ledger') },
    { key: 'in', label: 'Money in', icon: ArrowDownLeft, value: fmt0(earned), delta: pct(earned, earnedIn(prevFrom, prevTo)), spark: periods.map((p) => earnedIn(p.from, p.to)), onOpen: () => s.setPage('ledger') },
    {
      key: 'send', label: 'To balance', icon: Scale, value: fmt0(sends.total || owed), onOpen: () => s.setPage(s.plan ? 'plan' : 'balance'),
      foot: <span className="stat-note">{sends.count ? `${sends.count} transfer${sends.count === 1 ? '' : 's'} · ${loans.length} open loan${loans.length === 1 ? '' : 's'}` : 'Every account is square'}</span>,
    },
  ]

  // Buckets when there is a plan, otherwise accounts, ranked by what they hold.
  const leaders: Leader[] = s.plan
    ? (() => {
        const rows = bucketSummary(s.plan, s.accounts, bal, s.incomes).sort((a, b) => b.total - a.total)
        const top = Math.max(1, ...rows.map((r) => Math.abs(r.total)))
        return rows.slice(0, 4).map((g) => ({
          key: g.bucket.id,
          icon: <span className="leader-swatch" style={{ background: g.color }}>{g.bucket.percent}%</span>,
          name: g.bucket.name,
          count: fmt0(g.total),
          share: Math.abs(g.total) / top,
          color: g.color,
          badges: [{ text: `+${fmt0(g.thisMonth)} this month`, tone: 'add' as const }, ...(g.toSend > 0 ? [{ text: `${fmt0(g.toSend)} to send`, tone: 'del' as const }] : [])],
          pct: nw ? `${Math.round((g.total / nw) * 100)}% of net worth` : undefined,
          onOpen: () => s.setPage('accounts'),
        }))
      })()
    : (() => {
        const live = s.accounts.filter((a) => !a.archived).sort((a, b) => (bal[b.id] ?? 0) - (bal[a.id] ?? 0))
        const top = Math.max(1, ...live.map((a) => Math.abs(bal[a.id] ?? 0)))
        return live.slice(0, 4).map((a) => {
          const flowIn = real.filter((t) => t.accountId === a.id && t.amount > 0 && inRange(t.date, first, today)).reduce((x, t) => x + t.amount, 0)
          const flowOut = real.filter((t) => t.accountId === a.id && t.amount < 0 && inRange(t.date, first, today)).reduce((x, t) => x - t.amount, 0)
          return {
            key: a.id,
            icon: <AccountLogo account={a} size={32} />,
            name: a.name,
            count: fmt0(bal[a.id] ?? 0),
            share: Math.abs(bal[a.id] ?? 0) / top,
            color: `var(--series-${a.colorSlot})`,
            badges: [...(flowIn > 0.5 ? [{ text: `+${fmt0(flowIn)}`, tone: 'add' as const }] : []), ...(flowOut > 0.5 ? [{ text: `−${fmt0(flowOut)}`, tone: 'del' as const }] : [])],
            pct: nw ? `${Math.round(((bal[a.id] ?? 0) / nw) * 100)}% of net worth` : undefined,
            onOpen: () => s.setPage('accounts'),
          }
        })
      })()

  const due = dueWithin(s.bills, 7)
  const name = (id: string) => labelOf(s, id)
  const tasks = [
    ...sends.paybacks.map((t) => ({
      key: `p${t.fromId}${t.toId}`, status: 'send' as const, icon: <Scale size={15} strokeWidth={1.8} />,
      title: <>{name(t.fromId)} <ArrowRight size={13} className="faint" style={{ verticalAlign: -2 }} /> {name(t.toId)}</>,
      sub: `Pays back ${t.loanIds.length} loan${t.loanIds.length === 1 ? '' : 's'}`, amount: money(t.amount), onOpen: () => s.setPage('balance'),
    })),
    ...sends.shares.map(({ income, share, adv }) => ({
      key: `s${income.id}${share.bucketId}`, status: 'send' as const, icon: <Landmark size={15} strokeWidth={1.8} />,
      title: <>{name(income.accountId)} <ArrowRight size={13} className="faint" style={{ verticalAlign: -2 }} /> {name(share.toAccountId)}</>,
      sub: `${s.plan?.buckets.find((b) => b.id === share.bucketId)?.name ?? 'Plan'} share of ${money(income.amount, { cents: false })} income`, amount: money(adv!.send), onOpen: () => s.setPage('plan'),
    })),
    ...due.map(({ bill, due: d }) => ({
      key: `b${bill.id}`, status: 'due' as const, statusLabel: dueLabel(d).text, icon: <CalendarClock size={15} strokeWidth={1.8} />,
      title: bill.name, sub: [bill.category ?? 'Bill', bill.accountId ? name(bill.accountId) : null].filter(Boolean).join(' · '), amount: money(bill.amount), onOpen: () => s.setPage('bills'),
    })),
  ]

  const rangeLabel = `${prettyDate(first)} – ${prettyDate(today)}`
  return (
    <div className="page-content">
      <header className="page-head enter" style={{ '--i': 1 } as CSSProperties}>
        <div className="page-head-text">
          <h1 className="page-title">{greeting()}{s.profile?.firstName ? `, ${s.profile.firstName}` : ''}</h1>
          <p className="page-sub">{rangeLabel} · {s.accounts.filter((a) => !a.archived).length} accounts{s.plan ? ` in ${s.plan.buckets.length} buckets` : ''}</p>
        </div>
        <div className="page-actions">
        {onReports && <button className="btn" onClick={onReports}>Reports</button>}
        <div className="seg" role="tablist" aria-label="Range">
          <SegPill />
          {RANGES.map((r) => (
            <button key={r.id} role="tab" aria-selected={r.id === range} className={r.id === range ? 'on' : ''} onClick={() => setRange(r.id)}>{r.label}</button>
          ))}
        </div>
        </div>
      </header>

      <KpiRow key={range} items={kpis} />

      <div className="overview-grid">
        <section className="card obs-card enter" style={{ '--i': 3 } as CSSProperties}>
          <header className="card-head">
            <h2 className="card-title"><ChartNoAxesColumn size={15} strokeWidth={1.8} className="card-title-icon" />Spending</h2>
            <Legend series={chart} />
          </header>
          {chart.length ? <StackedBars key={range} labels={periods.map((p) => p.label)} series={chart} format={(n) => money(n, { cents: false })} /> : <Empty title="No spending yet">Nothing went out in this range.</Empty>}
        </section>

        <section className="card obs-card enter" style={{ '--i': 3.5 } as CSSProperties}>
          <header className="card-head">
            <h2 className="card-title">{s.plan ? 'Buckets' : 'Top accounts'}</h2>
            <button className="link-more" onClick={() => s.setPage('accounts')}>All <ArrowRight size={14} /></button>
          </header>
          <Leaders key={range} rows={leaders} />
        </section>
      </div>

      <section className="block enter" style={{ '--i': 4.5 } as CSSProperties}>
        <div className="block-head">
          <h2 className="block-title">Today</h2>
          <button className="link-more" onClick={() => s.setPage('balance')}>View all <ArrowRight size={14} /></button>
        </div>
        {tasks.length === 0 ? (
          <div className="task-empty">Nothing to send and no bills due this week. Every account is where it should be.</div>
        ) : (
          <ul className="task-list">
            {tasks.slice(0, 6).map(({ key, ...t }) => <TaskRow key={key} {...t} />)}
          </ul>
        )}
      </section>
    </div>
  )
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}
