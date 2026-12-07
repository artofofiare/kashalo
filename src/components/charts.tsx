import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { money, monthLabel, prettyDate } from '../lib/format'
import { useThemeColors } from './ui'
import type { Account } from '../lib/types'

interface TipProps {
  active?: boolean
  payload?: readonly { name?: unknown; value?: unknown; color?: string }[]
  label?: unknown
}

export function NetWorthChart({ data, height = 180 }: { data: { date: string; total: number }[]; height?: number }) {
  const c = useThemeColors()
  if (!c.accent) return <div style={{ height }} />
  const min = Math.min(...data.map((d) => d.total))
  const max = Math.max(...data.map((d) => d.total))
  const pad = (max - min) * 0.15 || 100
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
        <defs>
          <linearGradient id="nw" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.accent} stopOpacity={0.22} />
            <stop offset="100%" stopColor={c.accent} stopOpacity={0} />
          </linearGradient>
        </defs>
        <XAxis
          dataKey="date"
          tickFormatter={(d: string) => prettyDate(d)}
          tick={{ fill: c.ink3, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          minTickGap={40}
        />
        <YAxis hide domain={[min - pad, max + pad]} />
        <Tooltip
          cursor={{ stroke: c.ink3, strokeDasharray: '3 3' }}
          content={({ active, payload, label }: TipProps) =>
            active && payload?.length ? (
              <div className="chart-tip">
                <div className="t">{prettyDate(String(label), true)}</div>
                <div className="num" style={{ fontWeight: 650 }}>{money(Number(payload[0].value))}</div>
              </div>
            ) : null
          }
        />
        <Area type="monotone" dataKey="total" stroke={c.accent} strokeWidth={2} fill="url(#nw)" activeDot={{ r: 4, stroke: c.surface, strokeWidth: 2 }} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function CashflowChart({ data }: { data: { key: string; income: number; spending: number }[] }) {
  const c = useThemeColors()
  if (!c.s3) return <div style={{ height: 220 }} />
  return (
    <>
      <div className="legend" style={{ marginBottom: 8 }}>
        <span><i className="dot" style={{ background: c.s3 }} /> Income</span>
        <span><i className="dot" style={{ background: c.s2 }} /> Spending</span>
      </div>
      <ResponsiveContainer width="100%" height={210}>
        <BarChart data={data} margin={{ top: 6, right: 0, left: 0, bottom: 0 }} barGap={2} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke={c.line} />
          <XAxis dataKey="key" tickFormatter={monthLabel} tick={{ fill: c.ink3, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={(v: number) => money(v, { compact: true, cents: false })} tick={{ fill: c.ink3, fontSize: 11 }} axisLine={false} tickLine={false} width={58} />
          <Tooltip
            cursor={{ fill: c.line, opacity: 0.4 }}
            content={({ active, payload, label }: TipProps) =>
              active && payload?.length ? (
                <div className="chart-tip">
                  <div className="t">{monthLabel(String(label))}</div>
                  {payload.map((p) => (
                    <div key={String(p.name)} className="row" style={{ gap: 8 }}>
                      <i className="dot" style={{ background: p.color }} />
                      <span className="muted">{String(p.name)}</span>
                      <span className="spacer" />
                      <b className="num">{money(Number(p.value), { cents: false })}</b>
                    </div>
                  ))}
                </div>
              ) : null
            }
          />
          <Bar dataKey="income" name="Income" fill={c.s3} radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Bar dataKey="spending" name="Spending" fill={c.s2} radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </>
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
            <div className="num" style={{ fontWeight: 600 }}>{money(v, { cents: false })}</div>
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
          <div className="num small" style={{ textAlign: 'right', fontWeight: 600 }}>{money(r.total, { cents: false })}</div>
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
    <svg viewBox="0 0 240 150" width="100%" style={{ maxWidth: 280 }} role="img" aria-label={balanced ? 'Balanced' : 'Unbalanced'}>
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
