import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CircleAlert, CircleCheck, Sparkles, TrendingDown, TrendingUp } from 'lucide-react'
import { useStore } from '../lib/store'
import { balances } from '../lib/finance'
import { cashForecast, weeklyDigest } from '../lib/insights'
import { money, prettyDate } from '../lib/format'
import { AskKash } from './ui'

/** Home: Kash's weekly read and a 30-day cash forecast. Worked out on the device, so it works offline. */
export function KashWeek() {
  const s = useStore()
  const bal = balances(s)
  const fmt = (n: number) => money(n, { cents: false })
  const items = weeklyDigest(s, bal, fmt).slice(0, 5)
  const f = cashForecast(s, bal)
  const down = f.end < f.start
  const dips = f.low.balance < 0
  return (
    <div className="grid g-2 kash-week">
      <section className="card">
        <div className="card-head"><h2 className="card-title"><Sparkles size={15} className="title-ic" style={{ color: 'var(--brass)' }} />Your week, from Kash</h2></div>
        {items.length === 0 ? (
          <div className="small muted">A quiet week. Add entries or a statement and Kash will sum it up here.</div>
        ) : (
          <ul className="digest">
            {items.map((i) => (
              <li key={i.key} className={i.tone}>
                {i.tone === 'warn' || i.tone === 'bad' ? <CircleAlert size={14} /> : i.tone === 'good' ? <CircleCheck size={14} /> : <span className="digest-dot" />}
                <span>{i.text}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card">
        <div className="card-head" style={{ alignItems: 'baseline' }}>
          <h2 className="card-title">Next 30 days</h2>
          <span className="spacer" />
          <span className={`tiny ${down ? 'warn-text' : 'good-text'}`}>{down ? <TrendingDown size={12} /> : <TrendingUp size={12} />} {money(f.end - f.start, { cents: false, sign: true })}</span>
        </div>
        <div className="fc-head">
          <span className="hero-number num" style={{ fontSize: 28 }}>{fmt(f.end)}</span>
          <span className="small muted">
            {dips ? <>Dips below zero around <b>{prettyDate(f.low.date)}</b>. </> : f.low.balance < f.start * 0.5 ? <>Lowest is {fmt(f.low.balance)} on {prettyDate(f.low.date)}. </> : null}
            {fmt(f.incomeIn)} in, {fmt(f.billsOut)} in bills, about {fmt(f.dailySpend)} a day on everything else.
          </span>
        </div>
        <ResponsiveContainer width="100%" height={110}>
          <AreaChart data={f.points} margin={{ top: 6, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="fc-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <XAxis dataKey="date" hide />
            <YAxis hide domain={['dataMin', 'dataMax']} />
            {dips && <ReferenceLine y={0} stroke="var(--bad)" strokeDasharray="3 3" />}
            <Tooltip
              cursor={{ stroke: 'var(--line-strong)' }}
              contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, fontSize: 12 }}
              labelFormatter={(d) => prettyDate(String(d))}
              formatter={(v) => [money(Number(v), { cents: false }), 'Cash']}
            />
            <Area type="monotone" dataKey="balance" stroke="var(--series-1)" strokeWidth={2} fill="url(#fc-fill)" isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
        <div style={{ marginTop: 8 }}><AskKash prompt="Walk me through my cash for the next 30 days and anything I should watch." label="Ask Kash about it" /></div>
      </section>
    </div>
  )
}
