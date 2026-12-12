import { AccountLogo } from '../components/BankLogo'
import { Money } from '../components/Money'
import { useMemo, useState } from 'react'
import { CalendarClock, FileSearch, MoreHorizontal, NotebookPen, PieChart, Scale, Sparkles, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { NotificationBell, SearchBox } from '../components/HomeTop'
import { Composer } from '../components/Composer'
import { sendWithFiles } from '../ai/sendWithFiles'
import { smoothly } from '../lib/transition'
import { byPlan, labelOf, useStore } from '../lib/store'
import { bucketSummary } from '../lib/plan'
import { useChat } from '../ai/chat'
import { balances, cumulativeSpending, dailySpending, moneyFlow, monthlyCashflow, netWorth, outstanding, netWorthSeries, spendingByCategory, weekdaySpending } from '../lib/finance'
import { addDays, monthKey, money, monthLabel, prettyDate, todayISO } from '../lib/format'
import { Empty } from '../components/ui'
import { CategoryGlyph, CategoryIcon, categoryColor } from '../components/categoryIcon'
import { ChartHead, Period, StatTiles, pct } from '../components/viz/kit'
import { LineChartViz } from '../components/viz/LineChartCard'
import { COMBO_COLORS, ComboChart, type ComboSeries } from '../components/viz/ComboChart'
import { RotatingTile, type TileSlide } from '../components/RotatingTile'
import { cashForecast, unusualSpending, weeklyDigest } from '../lib/insights'
import { dueWithin } from '../lib/bills'
import { TrackBars } from '../components/viz/TrackBars'
import { RadialRings } from '../components/viz/RadialRings'
import { StageBars } from '../components/viz/StageBars'
import { Heatmap } from '../components/viz/Heatmap'
import { Sankey, type FlowNode } from '../components/viz/Sankey'
import { KTable } from '../components/KTable'
import { useBottomAlign } from '../components/motionKit'
import { ToSendCard, useSendItems } from './Plan'
import { Chip } from '@/components/base/badges/chip'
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

function NetWorthCard() {
  const s = useStore()
  const [range, setRange] = useState<RangeId>('3M')
  const [side, setSide] = useState<'assets' | 'liabilities'>('assets')
  const [hover, setHover] = useState<number | null>(null)
  const today = todayISO()
  const r = RANGES.find((x) => x.id === range)!
  const days = r.days === -1 ? Math.max(7, Math.round((Date.now() - new Date(new Date().getFullYear(), 0, 1).getTime()) / 86_400_000)) : r.days
  const series = useMemo(() => netWorthSeries(s, days, r.step), [s, days, r.step])
  const nw = netWorth(s)
  const start = series[0]?.total ?? nw
  const point = hover !== null ? series[hover] : null
  const shownValue = point ? point.total : nw
  const bal = balances(s)
  const live = s.accounts.filter((a) => !a.archived)
  const assets = live.filter((a) => (bal[a.id] ?? 0) >= 0).sort((a, b) => bal[b.id] - bal[a.id])
  const liabilities = live.filter((a) => (bal[a.id] ?? 0) < 0).sort((a, b) => bal[a.id] - bal[b.id])
  const assetTotal = assets.reduce((x, a) => x + bal[a.id], 0)
  const liabTotal = liabilities.reduce((x, a) => x + -bal[a.id], 0)
  const rows = side === 'assets' ? assets : liabilities
  const grouped = byPlan(s)

  return (
    <section className="card" style={{ paddingBottom: 12 }}>
      <ChartHead
        title="Net worth"
        to="accounts"
        label={point ? prettyDate(point.date, true) : range === 'YTD' ? 'This year' : `Last ${range}`}
        value={shownValue}
        format={{}}
        delta={pct(shownValue, start)}
        sub={point ? `${money(point.total - start, { sign: true, cents: false })} since ${prettyDate(series[0].date)}` : `${money(nw - start, { sign: true, cents: false })} since ${prettyDate(series[0]?.date ?? today)}`}
        right={<Period value={range} onChange={setRange} label="Time range" options={RANGES.map((x) => ({ id: x.id, label: x.id }))} />}
      />
      <div style={{ marginLeft: -6, marginRight: -6 }}>
        <LineChartViz data={series.map((p) => ({ key: p.date, value: p.total }))} height={190} onActive={setHover} />
      </div>

      <div className="seg seg-fill" role="tablist" aria-label="Assets or liabilities" style={{ margin: '14px 0 12px' }}>
        <button role="tab" aria-selected={side === 'assets'} className={side === 'assets' ? 'on' : ''} onClick={() => setSide('assets')}>
          Assets <span className="v num"><Money value={assetTotal} cents={false} /></span>
        </button>
        <button role="tab" aria-selected={side === 'liabilities'} className={side === 'liabilities' ? 'on' : ''} onClick={() => setSide('liabilities')}>
          Liabilities <span className="v num"><Money value={liabTotal} cents={false} /></span>
        </button>
      </div>
      {rows.length === 0 ? (
        <Empty title={side === 'assets' ? 'No assets yet' : 'No liabilities'}>{side === 'liabilities' ? 'No account is below zero.' : null}</Empty>
      ) : grouped && s.plan ? (
        <StageBars
          key={side + 'plan'}
          onOpen={() => s.setPage('accounts')}
          rows={bucketSummary(s.plan, rows, bal, s.incomes)
            .filter((g) => g.accounts.length)
            .map((g) => ({
              id: g.bucket.id,
              label: g.bucket.name,
              sub: `This month ${money(g.thisMonth, { cents: false })} · Total ${money(g.total, { cents: false })}`,
              value: Math.abs(g.total),
              color: g.color,
              icon: <span className="dot" style={{ background: g.color, width: 8, height: 8 }} />,
              items: [
                { id: 'month', label: 'This month, from income', value: g.thisMonth, color: 'transparent' },
                ...g.accounts.map((a) => ({ id: a.id, label: `${a.name}${a.institution ? ` · ${a.institution.split('·')[0].trim()}` : ''}`, value: Math.abs(bal[a.id]), color: `var(--series-${a.colorSlot})`, icon: <AccountLogo account={a} size={16} /> })),
              ],
            }))}
        />
      ) : (
        <StageBars
          key={side}
          onOpen={() => s.setPage('accounts')}
          rows={rows.map((a) => ({
            id: a.id,
            label: a.name,
            sub: [a.institution, a.purpose].filter(Boolean).join(' · '),
            value: Math.abs(bal[a.id]),
            color: `var(--series-${a.colorSlot})`,
            icon: <AccountLogo account={a} size={16} />,
          }))}
        />
      )}
      <div className="tiny faint" style={{ padding: '12px 0 0' }}>As of {prettyDate(today, true)} · {money(netWorth(s, addDays(today, -30)), { cents: false })} a month ago</div>
    </section>
  )
}

type CalView = 'day' | 'week' | 'month'
const isSpend = (t: { amount: number; kind: string }) => t.amount < 0 && t.kind !== 'transfer'

/** Spending by day, week or month: a heatmap for the month, track bars for the week, a list for today. */
function SpendCalendarCard() {
  const s = useStore()
  const [view, setView] = useState<CalView>('month')
  const [hoverDay, setHoverDay] = useState<number | null>(null)
  const [hoverWeek, setHoverWeek] = useState<number | null>(null)
  const today = todayISO()
  const month = monthKey(today)
  const [y, m] = month.split('-').map(Number)
  const dayNum = Number(today.slice(8, 10))
  const monthName = new Date(y, m - 1, 15).toLocaleDateString(undefined, { month: 'long' })

  const days = dailySpending(s, month)
  const prevKey = monthKey(addDays(`${month}-01`, -1))
  const prevDays = dailySpending(s, prevKey)
  const monday = addDays(today, -((new Date(today + 'T12:00:00').getDay() + 6) % 7))
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i)
    const txs = s.transactions.filter((t) => t.date === date && isSpend(t))
    return { date, total: txs.reduce((x, t) => x - t.amount, 0), count: txs.length }
  })
  const lastWeek = Array.from({ length: 7 }, (_, i) => addDays(monday, i - 7)).filter((d) => d <= addDays(today, -7))
  const lastWeekTotal = s.transactions.filter((t) => isSpend(t) && lastWeek.includes(t.date)).reduce((x, t) => x - t.amount, 0)
  const todays = s.transactions.filter((t) => t.date === today).sort((a, b) => a.amount - b.amount)

  const monthTotal = days.reduce((x, d) => x + d, 0)
  const prevSoFar = prevDays.slice(0, dayNum).reduce((x, d) => x + d, 0)
  const weekTotal = week.reduce((x, d) => x + d.total, 0)
  const dayTotal = todays.filter(isSpend).reduce((x, t) => x - t.amount, 0)

  let label: string
  let value: number
  let delta: number | null = null
  if (view === 'month') {
    label = hoverDay ? `${monthName} ${hoverDay}` : `Spent in ${monthName}`
    value = hoverDay ? days[hoverDay - 1] : monthTotal
    delta = hoverDay ? null : pct(monthTotal, prevSoFar)
  } else if (view === 'week') {
    const w = hoverWeek !== null ? week[hoverWeek] : null
    label = w ? prettyDate(w.date) : 'Spent this week'
    value = w ? w.total : weekTotal
    delta = w ? null : pct(weekTotal, lastWeekTotal)
  } else {
    label = 'Spent today'
    value = dayTotal
  }

  return (
    <section className="card" data-align-anchor="spend-calendar">
      <ChartHead
        title="Spending calendar"
        to="ledger"
        label={label}
        value={value}
        format={{}}
        delta={delta}
        goodWhenDown
        sub={view === 'month' && !hoverDay ? `vs the same point in ${monthLabel(prevKey)}` : view === 'week' && hoverWeek === null ? 'vs this point last week' : view === 'day' ? `${todays.filter(isSpend).length} payment${todays.filter(isSpend).length === 1 ? '' : 's'} today` : 'That day’s spending'}
        right={<Period value={view} onChange={setView} label="Calendar view" options={[{ id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }]} />}
      />

      {/* The month heatmap always holds the space, so the card keeps one size whichever view is on. */}
      <div className="cal-body">
        <div className={`cal-pane cal-month ${view === 'month' ? 'on' : ''}`} aria-hidden={view !== 'month'}>
          <Heatmap values={days} year={y} month={m} today={dayNum} onActive={setHoverDay} />
        </div>

        {view === 'week' && (
          <div className="cal-pane cal-over on">
            <TrackBars
              height="100%"
              onActive={setHoverWeek}
              highlight={week.findIndex((d) => d.date === today)}
              data={week.map((d) => ({ key: d.date, label: new Date(d.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' }), value: d.total, future: d.date > today }))}
            />
          </div>
        )}

        {view === 'day' && (
          <div className="cal-pane cal-over on">
            {todays.length === 0 ? (
              <Empty title="Nothing recorded today">Spending you log today shows up here.</Empty>
            ) : (
              <div className="list cal-scroll">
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
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function SpendingCard() {
  const s = useStore()
  const [hover, setHover] = useState<number | null>(null)
  const { data, prevKey } = cumulativeSpending(s)
  const cur = [...data].reverse().find((d) => d.current !== undefined)?.current ?? 0
  const day = Number(todayISO().slice(8, 10))
  const prevSameDay = data[day - 1]?.previous ?? 0
  const compare = monthLabel(prevKey)
  const h = hover !== null ? data[hover] : null
  const value = h ? (h.current ?? h.previous ?? 0) : cur
  const vs = h ? (h.previous ?? 0) : prevSameDay
  return (
    <section className="card">
      <ChartHead
        title="Spending pace"
        to="ledger"
        label={h ? `Day ${h.day}` : 'Spent this month'}
        value={value}
        delta={h && h.current === undefined ? null : pct(value, vs)}
        goodWhenDown
        sub={`${money(vs, { cents: false })} by this point in ${compare}`}
      />
      <LineChartViz
        data={data.map((d) => ({ key: String(d.day), value: d.current as number, compare: d.previous }))}
        height={120}
        axis="none"
        zeroBase
        onActive={setHover}
        xTicks={['1', '8', '15', '22', '29']}
        formatX={(k) => k.padStart(2, '0')}
      />
      <div className="vz-legend" style={{ marginTop: 6, marginBottom: 0 }}>
        <button type="button"><i className="line" style={{ background: 'var(--accent)' }} /> This month</button>
        <button type="button"><i className="line" style={{ background: 'var(--color-chart-neutral)' }} /> {compare}</button>
      </div>
    </section>
  )
}

function CategoryCard({ horizontal }: { horizontal?: boolean }) {
  const s = useStore()
  const [focus, setFocus] = useState<string | null>(null)
  const cats = spendingByCategory(s)
  const total = cats.reduce((x, c) => x + c.total, 0)
  const top = cats.slice(0, 5)
  const rest = cats.slice(5).reduce((x, c) => x + c.total, 0)
  const rings = [...top.map((c) => ({ id: c.category, label: c.category, value: c.total, color: categoryColor(c.category) })), ...(rest ? [{ id: 'rest', label: 'Everything else', value: rest, color: 'var(--ink-3)' }] : [])]
  const f = rings.find((r) => r.id === focus)
  const head = (
    <ChartHead
      title="Category breakdown"
      label={f ? f.label : 'Spent this month'}
      value={f ? f.value : total}
      sub={f ? `${((f.value / (total || 1)) * 100).toFixed(0)}% of spending` : `${cats.length} categor${cats.length === 1 ? 'y' : 'ies'}`}
    />
  )
  const tiles = <StatTiles active={focus} onActive={setFocus} tiles={rings.map((r) => ({ id: r.id, label: r.label, value: <Money value={r.value} cents={false} />, color: r.color }))} />
  if (cats.length === 0) return <section className="card">{head}<Empty title="No spending yet this month" /></section>
  if (horizontal) {
    return (
      <section className="card vz-split">
        <RadialRings data={rings} active={focus} onActive={setFocus} size={208} />
        <div className="vz-split-body">
          {head}
          {tiles}
        </div>
      </section>
    )
  }
  return (
    <section className="card">
      {head}
      <RadialRings data={rings} active={focus} onActive={setFocus} />
      {tiles}
    </section>
  )
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Average spend per weekday: which days of the week cost the most. */
function WeekdayCard() {
  const s = useStore()
  const [weeks, setWeeks] = useState<'4' | '12' | '26'>('12')
  const [hover, setHover] = useState<number | null>(null)
  const data = useMemo(() => weekdaySpending(s, Number(weeks)), [s, weeks])
  const overall = data.reduce((x, d) => x + d.total, 0) / Math.max(1, data.reduce((x, d) => x + d.days, 0))
  const top = data.reduce((a, b) => (b.average > a.average ? b : a), data[0])
  const d = hover !== null ? data[hover] : top
  const todayIdx = (new Date().getDay() + 6) % 7
  return (
    <section className="card vz-fill" data-align-to="spend-calendar">
      <ChartHead
        title="Which days I spend most"
        label={hover !== null ? `${WEEKDAYS[d.weekday]}s on average` : `${WEEKDAYS[top.weekday]}s cost the most`}
        value={d.average}
        delta={overall ? pct(d.average, overall) : null}
        goodWhenDown
        sub={`vs ${money(overall, { cents: false })} on an average day · spent on ${d.activeDays} of ${d.days} ${WEEKDAYS[d.weekday]}s`}
        right={<Period value={weeks} onChange={setWeeks} label="Weeks" options={[{ id: '4', label: '4W' }, { id: '12', label: '12W' }, { id: '26', label: '6M' }]} />}
      />
      <div className="vz-fill-chart">
      <TrackBars
        height="100%"
        color="var(--series-5)"
        highlight={todayIdx}
        onActive={setHover}
        data={data.map((x) => ({ key: String(x.weekday), label: WEEKDAYS[x.weekday].slice(0, 1), value: x.average }))}
      />
      </div>
    </section>
  )
}

function CashflowCard() {
  const s = useStore()
  const [months, setMonths] = useState<'3' | '6' | '12'>('6')
  const [focus, setFocus] = useState<ComboSeries | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const n = Number(months)
  const data = monthlyCashflow(s, n)
  const income = data.reduce((x, d) => x + d.income, 0)
  const spend = data.reduce((x, d) => x + d.spending, 0)
  const net = income - spend
  const h = hover !== null ? data[hover] : null
  const prev = hover ? data[hover - 1] : null
  const series: { id: ComboSeries; label: string }[] = [
    { id: 'income', label: 'Income' },
    { id: 'spending', label: 'Spending' },
    { id: 'net', label: 'Net cash flow' },
  ]
  const valueOf = (d: { income: number; spending: number }, k: ComboSeries) => (k === 'income' ? d.income : k === 'spending' ? d.spending : d.income - d.spending)
  const key = focus ?? 'net'
  return (
    <section className="card">
      <ChartHead
        title="Cash flow"
        label={h ? `${new Date(h.key + '-15T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} · ${series.find((x) => x.id === key)!.label}` : `${series.find((x) => x.id === key)!.label} · last ${n} months`}
        value={h ? valueOf(h, key) : valueOf({ income, spending: spend }, key)}
        format={{ cents: false, sign: key === 'net' }}
        delta={h && prev ? pct(valueOf(h, key), valueOf(prev, key)) : null}
        goodWhenDown={key === 'spending'}
        sub={h ? (prev ? 'vs the month before' : undefined) : `${monthLabel(data[0].key)} – ${monthLabel(data[data.length - 1].key)}`}
        right={<Period value={months} onChange={setMonths} label="Months" options={[{ id: '3', label: '3M' }, { id: '6', label: '6M' }, { id: '12', label: '12M' }]} />}
      />
      <div className="vz-legend" onMouseLeave={() => setFocus(null)}>
        {series.map((x) => (
          <button key={x.id} type="button" className={`${focus === x.id ? 'on' : ''} ${focus && focus !== x.id ? 'dim' : ''}`} onMouseEnter={() => setFocus(x.id)} onFocus={() => setFocus(x.id)}>
            <i className={x.id === 'net' ? 'line' : ''} style={{ background: COMBO_COLORS[x.id] }} /> {x.label}
          </button>
        ))}
      </div>
      <ComboChart data={data} height={240} focus={focus} onActive={setHover} formatX={(k) => monthLabel(k)} />
      <StatTiles
        active={focus}
        onActive={(id) => setFocus(id as ComboSeries | null)}
        tiles={[
          { id: 'income', label: 'Total income', value: <Money value={income} cents={false} />, color: COMBO_COLORS.income },
          { id: 'spending', label: 'Total spending', value: <Money value={spend} cents={false} />, color: COMBO_COLORS.spending },
          { id: 'net', label: 'Net cash flow', value: <span style={{ color: net >= 0 ? 'var(--good)' : 'var(--bad)' }}><Money value={net} cents={false} sign /></span>, color: COMBO_COLORS.net },
          { id: 'avg-in', label: 'Avg income / month', value: <Money value={income / n} cents={false} /> },
          { id: 'avg-out', label: 'Avg spending / month', value: <Money value={spend / n} cents={false} /> },
        ]}
      />
      <KTable
        className="section-gap-sm"
        ariaLabel="Cash flow by month"
        rows={[...data].reverse()}
        getId={(d) => d.key}
        initialSort={{ id: 'month', desc: true }}
        columns={[
          { id: 'month', header: 'Month', sort: (d) => d.key, cell: (d) => new Date(d.key + '-15T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) },
          { id: 'income', header: 'Income', align: 'right', sort: (d) => d.income, cell: (d) => money(d.income, { cents: false }) },
          { id: 'spending', header: 'Spending', align: 'right', sort: (d) => d.spending, cell: (d) => money(d.spending, { cents: false }) },
          {
            id: 'net', header: 'Net cash flow', align: 'right', sort: (d) => d.income - d.spending,
            cell: (d) => <Chip variant="caption" color={d.income - d.spending >= 0 ? 'lime' : 'rose'}>{money(d.income - d.spending, { cents: false, sign: true })}</Chip>,
          },
        ]}
      />
    </section>
  )
}

function MoneyFlowCard() {
  const s = useStore()
  const [months, setMonths] = useState<'1' | '3' | '6'>('3')
  const links = useMemo(() => moneyFlow(s, Number(months)), [s, months])
  const accName = (id: string) => labelOf(s, id)
  const ids = [...new Set(links.flatMap((l) => [l.source, l.target]))]
  const incomeColors = ['var(--series-3)', 'var(--series-1)', 'var(--series-5)', 'var(--series-4)']
  let ic = 0
  const nodes: FlowNode[] = ids.map((id) => {
    const [kind, rest] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)]
    if (kind === 'in') return { id, label: rest, column: 0, color: incomeColors[ic++ % incomeColors.length] }
    if (kind === 'acc') {
      const a = s.accounts.find((x) => x.id === rest)
      return { id, label: accName(rest), column: 1, color: a ? `var(--series-${a.colorSlot})` : 'var(--ink-3)' }
    }
    return { id, label: rest, column: 2, color: rest === 'Everything else' ? 'var(--ink-3)' : categoryColor(rest) }
  })
  const inTotal = links.filter((l) => l.source.startsWith('in:')).reduce((x, l) => x + l.value, 0)
  const outTotal = links.filter((l) => l.target.startsWith('cat:')).reduce((x, l) => x + l.value, 0)
  return (
    <section className="card">
      <ChartHead
        title="Money flow"
        label={`Came in · last ${months} month${months === '1' ? '' : 's'}`}
        value={inTotal}
        sub={`${money(outTotal, { cents: false })} went out through your accounts`}
        right={<Period value={months} onChange={setMonths} label="Months" options={[{ id: '1', label: '1M' }, { id: '3', label: '3M' }, { id: '6', label: '6M' }]} />}
      />
      {links.length === 0 ? <Empty title="No income or spending in this period" /> : <Sankey nodes={nodes} links={links} height={280} />}
    </section>
  )
}

function WhereItWentCard() {
  const s = useStore()
  const cats = spendingByCategory(s)
  const total = cats.reduce((x, c) => x + c.total, 0)
  return (
    <section className="card">
      <ChartHead title="Where it went" to="ledger" label="This month, by category" value={total} />
      {cats.length === 0 ? (
        <Empty title="No spending yet this month" />
      ) : (
        <StageBars
          total={total}
          rows={cats.slice(0, 8).map((c) => ({ id: c.category, label: c.category, value: c.total, color: categoryColor(c.category), icon: <CategoryGlyph category={c.category} /> }))}
          onOpen={() => s.setPage('ledger')}
        />
      )}
    </section>
  )
}

function Reports() {
  return (
    <div className="grid g-home">
      <div className="stack" style={{ gap: 16, minWidth: 0 }}>
        <CashflowCard />
        <MoneyFlowCard />
      </div>
      <div className="stack" style={{ gap: 16, minWidth: 0 }}>
        <CategoryCard />
        <WhereItWentCard />
      </div>
    </div>
  )
}

const ASKS: { label: string; icon: typeof Scale; prompt: string }[] = [
  { label: 'Plan transfers', icon: Scale, prompt: 'What do I need to send today to balance everything?' },
  { label: 'Read my note', icon: NotebookPen, prompt: 'Read my shared note and queue the new lines.' },
  { label: 'Check statement', icon: FileSearch, prompt: 'Check the loaded statement for transfers and costs I never recorded.' },
  { label: 'Where did it go?', icon: PieChart, prompt: 'Where did my spending go this month?' },
]

/** Prompt card at the foot of the soft Home: sends to Kash and opens the full-screen chat. */
function SoftAsk() {
  const [q, setQ] = useState('')
  const setPage = useStore((s) => s.setPage)
  const go = (text: string, files: File[] = []) => {
    if (!text.trim() && !files.length) return
    setPage('new')
    void sendWithFiles(text, files, { newChat: true })
    setQ('')
  }
  return (
    <section className="soft-ask" aria-label="Ask Kash">
      <div className="soft-ask-head">
        <span className="row" style={{ gap: 8 }}><Sparkles size={15} strokeWidth={1.6} /> Kash can record loans, read your note and mark transfers sent</span>
      </div>
      <div className="soft-input">
        <Composer value={q} onChange={setQ} onSend={go} placeholder="Example: “Bills paid 18.99 for Everyday’s Amazon order”" className="flat" />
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
  const chatOpen = useChat((c) => c.open)
  const [tab, setTab] = useState<'overview' | 'reports'>('overview')
  useBottomAlign([tab])
  const nw = netWorth(s)
  const nw90 = netWorth(s, addDays(todayISO(), -90))
  const pct = nw90 ? ((nw - nw90) / Math.abs(nw90)) * 100 : 0
  const sends = useSendItems()
  const { data, prevKey } = cumulativeSpending(s)
  const spent = [...data].reverse().find((d) => d.current !== undefined)?.current ?? 0
  const prevSame = data[Number(todayISO().slice(8, 10)) - 1]?.previous ?? 0
  const live = s.accounts.filter((a) => !a.archived).length

  // Kash's read of the week and the month ahead takes turns with the headline numbers.
  const bal = balances(s)
  const fmt0 = (n: number) => money(n, { cents: false })
  const fc = cashForecast(s, bal)
  const digest = weeklyDigest(s, bal, fmt0)
  const odd = unusualSpending(s.transactions)
  const due = dueWithin(s.bills, 7)
  const go = (p: Page) => () => s.setPage(p)
  const week = digest.find((d) => d.key === 'spent')

  // Thin line charts for the glass tiles.
  const today = todayISO()
  const nwLine = Array.from({ length: 13 }, (_, k) => netWorth(s, addDays(today, -(12 - k) * 7)))
  const fcLine = fc.points.filter((_, k) => k % 2 === 0).map((p) => p.balance)
  const daysIn = data.length
  const spendLine = data.map((d) => d.current).filter((v): v is number => v !== undefined)
  const weekLine = Array.from({ length: 7 }, (_, k) => {
    const d = addDays(today, k - 6)
    return -s.transactions.filter((t) => t.date === d && t.amount < 0 && t.kind !== 'transfer').reduce((x, t) => x + t.amount, 0)
  })
  const lent = s.loans.reduce((x, l) => x + l.amount, 0)
  const sendDone = lent ? 1 - s.loans.reduce((x, l) => x + outstanding(l), 0) / lent : 1
  const signPct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%`
  const dayName = new Date(today + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' })

  const tiles: TileSlide[][] = [
    [
      { key: 'nw', icon: Wallet, c: 'var(--series-1)', label: 'Net worth', word: 'Grow', top: `Net worth · ${signPct(pct)} in 3 months`, onOpen: go('accounts'),
        chart: { values: nwLine, base: nwLine[0], tag: signPct(pct) },
        body: <><b><Money value={nw} cents={false} intro /></b> across {s.plan ? `${s.plan.buckets.length} buckets` : `${live} accounts`}, {pct >= 0 ? 'up' : 'down'} {Math.abs(pct).toFixed(1)}% in the last three months.</> },
      { key: 'fc', icon: fc.end >= fc.start ? TrendingUp : TrendingDown, c: 'var(--series-1)', label: 'Next 30 days', word: 'Ahead', top: `Next 30 days · ${fmt0(fc.end)} by ${prettyDate(addDays(today, 30))}`, onOpen: go('bills'),
        chart: { values: fcLine, base: 0 < Math.min(...fcLine) ? undefined : 0, tag: '30 d' },
        body: fc.low.balance < 0
          ? <>Cash could dip below zero around <b>{prettyDate(fc.low.date)}</b>. About <b>{fmt0(fc.end)}</b> by {prettyDate(addDays(todayISO(), 30))}.</>
          : <>About <b>{fmt0(fc.end)}</b> in 30 days: {fmt0(fc.incomeIn)} in, {fmt0(fc.billsOut)} in bills, ~{fmt0(fc.dailySpend)} a day on the rest.</> },
    ],
    [
      { key: 'send', icon: Scale, c: 'var(--series-2)', label: 'To send', word: 'Send', top: sends.count ? `To send · ${sends.count} transfer${sends.count === 1 ? '' : 's'}` : 'To send · all square', onOpen: go(s.plan ? 'plan' : 'balance'),
        chart: { values: [0, sendDone * 0.55, sendDone * 0.8, sendDone, sendDone, sendDone], tag: `${Math.round(sendDone * 100)}% back` },
        body: sends.count
          ? <>Send <b><Money value={sends.total} cents={false} intro /></b> in {sends.count} transfer{sends.count === 1 ? '' : 's'} to put every share and loan in place.</>
          : <>Everything is in place. Nothing to send today.</> },
      ...(due.length ? [{ key: 'bills', icon: CalendarClock, c: 'var(--series-2)', label: 'Bills this week', word: 'Cover', top: `Bills · ${due.length} this week`, onOpen: go('bills'),
        body: <><b>{due.length} bill{due.length === 1 ? '' : 's'}</b> due in the next 7 days, <b>{fmt0(due.reduce((x, d) => x + d.bill.amount, 0))}</b> in all. {due[0].bill.name} is first.</> }] : []),
    ],
    [
      { key: 'spend', icon: PieChart, c: 'var(--series-3)', label: 'Spending', word: 'Spend', top: `Spending · ${monthLabel(monthKey(today))}`, onOpen: go('ledger'),
        chart: { values: spendLine, base: data.map((d) => d.previous), upTo: spendLine.length / Math.max(1, daysIn), tag: `${dayName} · ${fmt0(spent)}`, baseTag: monthLabel(prevKey) },
        body: <><b><Money value={spent} cents={false} intro /></b> spent this month, {fmt0(Math.abs(spent - prevSame))} {spent <= prevSame ? 'less' : 'more'} than this point in {monthLabel(prevKey)}.</> },
      ...(week ? [{ key: 'week', icon: Sparkles, c: 'var(--series-3)', label: 'Your week', word: 'Week', top: 'Your week · last 7 days', chart: { values: weekLine, tag: `${dayName} · ${fmt0(weekLine[6])}` }, onOpen: go('ledger'), body: <>{week.text.replace(/^You spent ([^ ]+)/, 'You spent $1')}</> }] : []),
      ...(odd.length ? [{ key: 'odd', icon: TrendingUp, c: 'var(--series-3)', label: 'Running high', word: 'Watch', top: `Running high · ${odd[0].category}`, onOpen: go('ledger'),
        body: <><b>{odd[0].category}</b> is up {Math.round(odd[0].change)}% on your usual for this point in the month{odd[1] ? <>, and {odd[1].category} +{Math.round(odd[1].change)}%</> : null}.</> }] : []),
    ],
  ]

  return (
    <div className="soft">
      <div className="soft-top">
        <SearchBox />
        <div className="row" style={{ justifyContent: 'flex-end', gap: 10 }}>
          <div className="seg" role="tablist" aria-label="Home view">
            {(['overview', 'reports'] as const).map((t) => (
              <button key={t} className={t === tab ? 'on' : ''} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t === 'overview' ? 'Overview' : 'Reports'}</button>
            ))}
          </div>
          {!chatOpen && (
            <button className="bell-btn" title="Ask Kash in the side panel (⌘J)" aria-label="Show Kash panel" onClick={() => smoothly(() => useChat.getState().setOpen(true))}>
              <Sparkles size={16} strokeWidth={1.6} color="var(--brass)" />
            </button>
          )}
          <NotificationBell />
        </div>
      </div>

      {tab === 'reports' ? (
        <div style={{ marginTop: 28 }}><Reports /></div>
      ) : (
      <>
      <div className="soft-hero">
        <h1 className="headline">{greeting()}{s.profile?.firstName ? `, ${s.profile.firstName}` : ''}. Here’s where your money stands.</h1>
      </div>

      <div className="soft-tiles">
        {tiles.map((t, k) => <RotatingTile key={k} slides={t} tone={(['grow', 'reserve', 'spend'] as const)[k]} offset={k * 2600} />)}
      </div>

      <SoftAsk />

      <h2 className="soft-h2">The details</h2>
      <div className="grid g-home g-level">
        <div className="stack" style={{ gap: 16, minWidth: 0 }}>
          <NetWorthCard />
          <SpendCalendarCard />
          <CategoryCard horizontal />
        </div>
        <div className="stack" style={{ gap: 16, minWidth: 0 }}>
          <ToSendCard />
          <SpendingCard />
          <WeekdayCard />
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
