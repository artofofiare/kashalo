import { Area, AreaChart, Bar, CartesianGrid, Cell, ComposedChart, Line, LineChart, Pie, PieChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { money, monthLabel, prettyDate } from '../lib/format'
import { useThemeColors } from './ui'
import type { Account } from '../lib/types'

interface TipProps {
  active?: boolean
  payload?: readonly { name?: unknown; value?: unknown; color?: string }[]
  label?: unknown
}

const MONO = "'Geist Mono Variable', ui-monospace, monospace"
const tick = (fill: string) => ({ fill, fontSize: 10, fontFamily: MONO, letterSpacing: '0.04em' })

function Tip({ title, rows }: { title: string; rows: { label?: string; value: string; color?: string }[] }) {
  return (
    <div className="chart-tip">
      <div className="t">{title}</div>
      {rows.map((r, i) => (
        <div key={i} className="row" style={{ gap: 8 }}>
          {r.color && <i className="dot" style={{ background: r.color }} />}
          {r.label && <span className="muted">{r.label}</span>}
          <span className="spacer" />
          <span className="num">{r.value}</span>
        </div>
      ))}
    </div>
  )
}

/** Net worth: a soft blue area with the latest point marked and a quiet mono scale on the right. */
export function NetWorthChart({ data, height = 180 }: { data: { date: string; total: number }[]; height?: number }) {
  const c = useThemeColors()
  if (!c.accent || !data.length) return <div style={{ height }} />
  const min = Math.min(...data.map((d) => d.total))
  const max = Math.max(...data.map((d) => d.total))
  const pad = (max - min) * 0.12 || 100
  const last = data[data.length - 1]
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="nw" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.accent} stopOpacity={0.32} />
            <stop offset="100%" stopColor={c.accent} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <XAxis dataKey="date" hide />
        <YAxis
          orientation="right"
          domain={[min - pad, max + pad]}
          tickCount={5}
          tickFormatter={(v: number) => money(v, { compact: true, cents: false })}
          tick={tick(c.ink3)}
          axisLine={false}
          tickLine={false}
          width={52}
        />
        <Tooltip
          cursor={{ stroke: c.ink3, strokeDasharray: '2 3' }}
          content={({ active, payload, label }: TipProps) =>
            active && payload?.length ? <Tip title={prettyDate(String(label), true)} rows={[{ value: money(Number(payload[0].value)) }]} /> : null
          }
        />
        <Area type="monotone" dataKey="total" stroke={c.accent} strokeWidth={1.5} fill="url(#nw)" activeDot={{ r: 3.5, stroke: c.surface, strokeWidth: 2 }} isAnimationActive={false} />
        <ReferenceDot x={last.date} y={last.total} r={3.5} fill={c.accent} stroke={c.surface} strokeWidth={2} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

/** Cash flow by month: income and spending bars with net cash flow as a dotted line. */
export function CashflowChart({ data, height = 240 }: { data: { key: string; income: number; spending: number }[]; height?: number }) {
  const c = useThemeColors()
  if (!c.s2) return <div style={{ height }} />
  const rows = data.map((d) => ({ ...d, net: +(d.income - d.spending).toFixed(2) }))
  return (
    <>
      <div className="legend" style={{ marginBottom: 10 }}>
        <span><i className="dot" style={{ background: c.s1 }} /> Income</span>
        <span><i className="dot" style={{ background: c.s2 }} /> Spending</span>
        <span><i className="dash" /> Net cash flow</span>
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={rows} margin={{ top: 6, right: 0, left: 0, bottom: 0 }} barGap={3} barCategoryGap="30%">
          <CartesianGrid vertical={false} stroke={c.line} />
          <XAxis dataKey="key" tickFormatter={(k: string) => monthLabel(k).toUpperCase()} tick={tick(c.ink3)} axisLine={false} tickLine={false} />
          <YAxis orientation="right" tickFormatter={(v: number) => money(v, { compact: true, cents: false })} tick={tick(c.ink3)} axisLine={false} tickLine={false} width={56} />
          <ReferenceLine y={0} stroke={c.ink3} strokeOpacity={0.5} />
          <Tooltip
            cursor={{ fill: c.line, opacity: 0.5 }}
            content={({ active, payload, label }: TipProps) =>
              active && payload?.length ? (
                <Tip
                  title={monthLabel(String(label))}
                  rows={payload.map((p) => ({ label: String(p.name), value: money(Number(p.value), { cents: false }), color: p.color }))}
                />
              ) : null
            }
          />
          <Bar dataKey="income" name="Income" fill={c.s1} radius={[3, 3, 0, 0]} maxBarSize={18} isAnimationActive={false} />
          <Bar dataKey="spending" name="Spending" fill={c.s2} radius={[3, 3, 0, 0]} maxBarSize={18} isAnimationActive={false} />
          <Line dataKey="net" name="Net" type="monotone" stroke={c.ink} strokeWidth={1.2} strokeDasharray="3 4" dot={{ r: 2.5, fill: c.ink, strokeWidth: 0 }} activeDot={{ r: 3.5 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </>
  )
}

/** This month's running spend (solid) against last month's (dashed). */
export function SpendPaceChart({ data, height = 110, compareLabel }: { data: { day: number; current?: number; previous?: number }[]; height?: number; compareLabel: string }) {
  const c = useThemeColors()
  if (!c.accent) return <div style={{ height }} />
  const lastCur = [...data].reverse().find((d) => d.current !== undefined)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 6, left: 6, bottom: 0 }}>
        <XAxis dataKey="day" ticks={[1, 8, 15, 22, 29]} tickFormatter={(d: number) => String(d).padStart(2, '0')} tick={tick(c.ink3)} axisLine={false} tickLine={false} interval={0} />
        <YAxis hide domain={[0, 'dataMax']} />
        <Tooltip
          cursor={{ stroke: c.ink3, strokeDasharray: '2 3' }}
          content={({ active, payload, label }: TipProps) =>
            active && payload?.length ? (
              <Tip
                title={`Day ${label}`}
                rows={payload.filter((p) => p.value !== undefined).map((p) => ({ label: p.name === 'previous' ? compareLabel : 'This month', value: money(Number(p.value), { cents: false }), color: p.color }))}
              />
            ) : null
          }
        />
        <Line dataKey="previous" name="previous" type="stepAfter" stroke={c.ink3} strokeWidth={1.2} strokeDasharray="3 3" dot={false} isAnimationActive={false} />
        <Line dataKey="current" name="current" type="stepAfter" stroke={c.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
        {lastCur && <ReferenceDot x={lastCur.day} y={lastCur.current} r={3.5} fill={c.accent} stroke={c.surface} strokeWidth={2} />}
      </LineChart>
    </ResponsiveContainer>
  )
}

/** A thick ring of category spending with the total in the middle. */
export function CategoryDonut({ data, total, label }: { data: { category: string; total: number; color: string }[]; total: number; label: string }) {
  const c = useThemeColors()
  const rows = data.length ? data : [{ category: 'None', total: 1, color: c.line || '#eee' }]
  return (
    <div className="donut-wrap">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={rows} dataKey="total" nameKey="category" innerRadius="74%" outerRadius="100%" paddingAngle={data.length > 1 ? 1.5 : 0} stroke="none" startAngle={90} endAngle={-270} isAnimationActive={false}>
            {rows.map((r) => <Cell key={r.category} fill={r.color} />)}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="donut-center">
        <div className="v num">{money(total, { cents: false })}</div>
        <div className="k">{label}</div>
      </div>
    </div>
  )
}

/** Horizontal bars: where the money lives, one colour per account. */
export function AllocationBars({ accounts, balances }: { accounts: Account[]; balances: Record<string, number> }) {
  const rows = accounts.filter((a) => !a.archived).map((a) => ({ a, v: balances[a.id] ?? 0 })).sort((x, y) => y.v - x.v)
  const total = rows.reduce((s, r) => s + Math.max(0, r.v), 0) || 1
  const max = Math.max(...rows.map((r) => r.v), 1)
  return (
    <div>
      {rows.map(({ a, v }) => (
        <div className="bar-row" key={a.id} title={`${a.name}: ${money(v)}`}>
          <div style={{ minWidth: 0 }}>
            <div className="acc-chip" style={{ fontSize: 13 }}>
              <span className="dot" style={{ background: `var(--series-${a.colorSlot})` }} />
              {a.name}
            </div>
            <div className="tiny faint" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.institution}</div>
          </div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${Math.max(1, (Math.max(0, v) / max) * 100)}%`, background: `var(--series-${a.colorSlot})` }} />
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="num" style={{ fontWeight: 400 }}>{money(v, { cents: false })}</div>
            <div className="tiny faint num">{((Math.max(0, v) / total) * 100).toFixed(0)}%</div>
          </div>
        </div>
      ))}
    </div>
  )
}

export function CategoryBars({ data, limit = 7 }: { data: { category: string; total: number }[]; limit?: number }) {
  const rows = data.slice(0, limit)
  const rest = data.slice(limit).reduce((s, r) => s + r.total, 0)
  if (rest > 0) rows.push({ category: 'Everything else', total: rest })
  const max = Math.max(...rows.map((r) => r.total), 1)
  return (
    <div>
      {rows.map((r) => (
        <div className="bar-row" key={r.category} style={{ gridTemplateColumns: '120px minmax(0,1fr) 80px' }} title={`${r.category}: ${money(r.total)}`}>
          <div className="small">{r.category}</div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(r.total / max) * 100}%`, background: 'var(--accent)' }} />
          </div>
          <div className="num small" style={{ textAlign: 'right', fontWeight: 400 }}>{money(r.total, { cents: false })}</div>
        </div>
      ))}
    </div>
  )
}

/** The balancing scale: tilts toward the side that is owed money. */
export function Scale({ owed, total }: { owed: number; total: number }) {
  const tilt = total === 0 ? 0 : Math.max(-12, Math.min(12, (owed / Math.max(total, 1)) * 12))
  const balanced = total < 0.01
  const c = useThemeColors()
  return (
    <svg viewBox="0 0 240 150" width="100%" style={{ maxWidth: 190 }} role="img" aria-label={balanced ? 'Balanced' : 'Unbalanced'}>
      <line x1="120" y1="28" x2="120" y2="128" stroke={c.ink3} strokeWidth="3" strokeLinecap="round" />
      <path d="M90 132 h60" stroke={c.ink3} strokeWidth="4" strokeLinecap="round" />
      <circle cx="120" cy="26" r="7" fill={c.s1} />
      <g style={{ transform: `rotate(${balanced ? 0 : tilt}deg)`, transformOrigin: '120px 30px', transition: 'transform 0.9s cubic-bezier(.3,1.6,.5,1)' }}>
        <line x1="40" y1="30" x2="200" y2="30" stroke={c.ink2} strokeWidth="3" strokeLinecap="round" />
        <g>
          <line x1="44" y1="30" x2="30" y2="78" stroke={c.ink3} />
          <line x1="44" y1="30" x2="58" y2="78" stroke={c.ink3} />
          <path d="M24 78 h40 a20 10 0 0 1 -40 0z" fill={balanced ? c.good : c.s2} opacity="0.9" />
        </g>
        <g>
          <line x1="196" y1="30" x2="182" y2="78" stroke={c.ink3} />
          <line x1="196" y1="30" x2="210" y2="78" stroke={c.ink3} />
          <path d="M176 78 h40 a20 10 0 0 1 -40 0z" fill={balanced ? c.good : c.accent} opacity="0.85" />
        </g>
      </g>
    </svg>
  )
}

/** Every account as a tinted "jar": where it lives, what it holds, and its share of the total. */
export function AccountJars({ accounts, balances, onOpen }: { accounts: Account[]; balances: Record<string, number>; onOpen?: (id: string) => void }) {
  const rows = accounts.filter((a) => !a.archived).map((a) => ({ a, v: balances[a.id] ?? 0 })).sort((x, y) => y.v - x.v)
  const total = rows.reduce((s, r) => s + Math.max(0, r.v), 0) || 1
  return (
    <div className="jars">
      {rows.map(({ a, v }) => {
        const share = (Math.max(0, v) / total) * 100
        return (
          <button
            key={a.id}
            className="jar"
            style={{ ['--c' as string]: `var(--series-${a.colorSlot})` }}
            onClick={() => onOpen?.(a.id)}
            title={a.purpose || a.name}
          >
            <span className="jar-name"><span className="dot" style={{ background: `var(--series-${a.colorSlot})` }} />{a.name}</span>
            <span className="jar-meta">{a.institution}</span>
            <span className="jar-bal num">{money(v, { cents: false })}</span>
            <span className="jar-meta">{a.purpose || `${share.toFixed(0)}% of everything`}</span>
            <span className="meter" aria-label={`${share.toFixed(0)}% of total`}><span style={{ width: `${Math.max(2, share)}%` }} /></span>
          </button>
        )
      })}
    </div>
  )
}
