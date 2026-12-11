import { useId, type CSSProperties, type ReactNode } from 'react'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { Roll } from './motion'

/*
  Building blocks in the Obsidian UI dashboard style (ObsidianUI, MIT):
  grey fill tiles, a sparkline that draws in from the left, stacked bars that grow
  from the baseline, share bars that sweep across, and digits that roll into place.
*/

/** Soft line with a fading area and a dot on the latest value. */
export function Sparkline({ data, tone = 'good', height = 34 }: { data: number[]; tone?: 'good' | 'bad' | 'flat'; height?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const width = 132
  if (data.length < 2) return <div className="spark-empty" style={{ height }} />
  const min = Math.min(...data)
  const max = Math.max(...data)
  const pts = data.map((v, i) => [(i / (data.length - 1)) * width, height - 3 - ((v - min) / (max - min || 1)) * (height - 8)])
  let line = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2
    const my = (pts[i][1] + pts[i + 1][1]) / 2
    line += ` Q ${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`
  }
  const last = pts[pts.length - 1]
  line += ` T ${last[0].toFixed(1)} ${last[1].toFixed(1)}`
  const area = `${line} L ${width} ${height} L 0 ${height} Z`
  return (
    <svg className="spark" data-tone={tone} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ height }} aria-hidden>
      <defs>
        <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.24" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#g${id})`} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
      <circle className="spark-dot" cx={last[0]} cy={last[1]} r={2.6} fill="currentColor" />
    </svg>
  )
}

/** Change against the last period, as a small pill. */
export function Delta({ value, lowerIsBetter, delay = 0 }: { value: number | null; lowerIsBetter?: boolean; delay?: number }) {
  if (value === null || !Number.isFinite(value)) return null
  const good = lowerIsBetter ? value <= 0 : value >= 0
  const Icon = value < 0 ? TrendingDown : TrendingUp
  return (
    <span className="delta" data-good={good}>
      <Icon size={13} strokeWidth={2} />
      <Roll value={`${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(Math.abs(value) >= 10 ? 0 : 1)}%`} delay={delay} />
    </span>
  )
}

export interface Kpi {
  key: string
  label: string
  icon: typeof TrendingUp
  value: string
  delta?: number | null
  lowerIsBetter?: boolean
  spark?: number[]
  foot?: ReactNode
  onOpen?: () => void
}

/** The row of headline numbers at the top of a page. */
export function KpiRow({ items }: { items: Kpi[] }) {
  return (
    <ul className="stats">
      {items.map((k, i) => {
        const good = k.delta == null ? true : k.lowerIsBetter ? k.delta <= 0 : k.delta >= 0
        return (
          <li key={k.key} className={`stat enter ${k.onOpen ? 'clickable' : ''}`} style={{ '--i': 2 + i * 0.4 } as CSSProperties}>
            {k.onOpen && <button className="stat-hit" aria-label={`Open ${k.label}`} onClick={k.onOpen} />}
            <span className="stat-label"><k.icon size={16} strokeWidth={1.7} className="stat-icon" />{k.label}</span>
            <div className="stat-row">
              <Roll className="stat-value" value={k.value} delay={420 + i * 70} />
              <Delta value={k.delta ?? null} lowerIsBetter={k.lowerIsBetter} delay={500 + i * 70} />
            </div>
            {k.spark ? <Sparkline data={k.spark} tone={good ? 'good' : 'bad'} /> : <div className="stat-foot">{k.foot}</div>}
          </li>
        )
      })}
    </ul>
  )
}

export interface BarSeries { key: string; label: string; color: string; values: number[] }

function niceCeil(n: number) {
  if (n <= 0) return 10
  const p = Math.pow(10, Math.floor(Math.log10(n)))
  const m = n / p
  const step = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10
  return step * p
}

/** Stacked bars that grow up from the baseline, one column per period. Hover dims the others. */
export function StackedBars({ labels, series, format }: { labels: string[]; series: BarSeries[]; format: (n: number) => string }) {
  const totals = labels.map((_, i) => series.reduce((x, s) => x + (s.values[i] ?? 0), 0))
  const ceil = niceCeil(Math.max(0, ...totals))
  const short = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(Math.round(n)))
  return (
    <figure className="chart" role="img" aria-label={labels.map((l, i) => `${l} ${format(totals[i])}`).join(', ')}>
      <div className="chart-grid" aria-hidden>
        {[1, 0.5, 0].map((f) => <span key={f} data-value={short(ceil * f)} />)}
      </div>
      <ol className="chart-cols" aria-hidden style={{ '--cols': Math.max(1, labels.length) } as CSSProperties}>
        {labels.map((label, i) => (
          <li key={label + i} className="chart-col" style={{ '--col': i } as CSSProperties}>
            <div className="bar-wrap" data-tip={`${label} · ${format(totals[i])}`} style={{ height: `${(totals[i] / ceil) * 100}%` }}>
              <div className="bar">
                {series.map((s) => {
                  const v = s.values[i] ?? 0
                  return v > 0 ? <span key={s.key} className="bar-seg" style={{ flexGrow: v, '--c': s.color } as CSSProperties} /> : null
                })}
              </div>
            </div>
            <span className="chart-label">{label}</span>
          </li>
        ))}
      </ol>
    </figure>
  )
}

export function Legend({ series }: { series: { key: string; label: string; color: string }[] }) {
  return (
    <ul className="legend">
      {series.map((s) => <li key={s.key}><i style={{ '--c': s.color } as CSSProperties} />{s.label}</li>)}
    </ul>
  )
}

export interface Leader { key: string; icon: ReactNode; name: string; count: string; share: number; color: string; badges?: { text: string; tone: 'add' | 'del' | 'plain' }[]; pct?: string; onOpen?: () => void }

/** Ranked rows with a share bar that sweeps in, like Obsidian's top contributors. */
export function Leaders({ rows }: { rows: Leader[] }) {
  return (
    <ol className="leaders">
      {rows.map((r, i) => (
        <li key={r.key} className="leader" style={{ '--row': i, '--c': r.color } as CSSProperties}>
          <span className="leader-icon">{r.icon}</span>
          <div className="leader-main">
            <div className="leader-line">
              {r.onOpen ? <button className="leader-name link" onClick={r.onOpen}>{r.name}</button> : <span className="leader-name">{r.name}</span>}
              <span className="leader-count"><Roll value={r.count} delay={560 + i * 80} /></span>
            </div>
            <div className="share" aria-hidden><span className="share-fill" style={{ '--share': Math.max(0.02, Math.min(1, r.share)) } as CSSProperties} /></div>
            <div className="leader-meta">
              {r.badges?.map((b) => <span key={b.text} className={`obs-badge ${b.tone}`}>{b.text}</span>)}
              {r.pct && <span className="leader-pct">{r.pct}</span>}
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}

export type Status = 'send' | 'due' | 'queued' | 'done' | 'info'

const STATUS_LABEL: Record<Status, string> = { send: 'To send', due: 'Due soon', queued: 'Queued', done: 'Done', info: 'Info' }

export function StatusPill({ status, label }: { status: Status; label?: string }) {
  return <span className="obs-pill" data-status={status}><i />{label ?? STATUS_LABEL[status]}</span>
}

/** One item on a "today" list: a tinted icon, a title and a sub-line, a status and a Details button. */
export function TaskRow({ icon, status, statusLabel, title, sub, amount, action = 'Details', onOpen }: {
  icon: ReactNode; status: Status; statusLabel?: string; title: ReactNode; sub: ReactNode; amount?: string; action?: string; onOpen: () => void
}) {
  return (
    <li className="task-row">
      <span className="status-dot" data-status={status}>{icon}</span>
      <div className="task-text">
        <div className="task-title">{title}</div>
        <div className="task-sub">{sub}</div>
      </div>
      {amount && <span className="task-amt num">{amount}</span>}
      <StatusPill status={status} label={statusLabel} />
      <button className="btn-details" onClick={onOpen}>{action}</button>
    </li>
  )
}
