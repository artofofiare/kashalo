import { useState } from 'react'
import { money } from '../../lib/format'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const TIERS = [0, 18, 36, 58, 82]

const tierOf = (v: number, max: number) => (v <= 0 ? 0 : Math.min(4, 1 + Math.floor((v / max) * 3.999)))
const tint = (t: number) => (t === 0 ? 'var(--sunken)' : `color-mix(in srgb, var(--accent) ${TIERS[t]}%, var(--sunken))`)

/**
 * A month of daily spending as a tinted grid (Monday first). Hovering a day rings
 * it, darkens its weekday and week labels, and reports the day so the headline
 * can swap to it.
 */
export function Heatmap({
  values, year, month, today, onActive,
}: {
  /** Spend per day of the month, index 0 = the 1st. */
  values: number[]
  year: number
  /** 1-12 */
  month: number
  /** Day of month that is today (later days are blank). */
  today: number
  onActive?: (day: number | null) => void
}) {
  const [hover, setHover] = useState<number | null>(null)
  const set = (d: number | null) => {
    setHover(d)
    onActive?.(d)
  }
  const lead = (new Date(year, month - 1, 1).getDay() + 6) % 7
  const weeks = Math.ceil((lead + values.length) / 7)
  const max = Math.max(...values.slice(0, today), 1)
  const hoverCol = hover ? (lead + hover - 1) % 7 : -1
  const hoverRow = hover ? Math.floor((lead + hover - 1) / 7) : -1
  const monthShort = new Date(year, month - 1, 15).toLocaleDateString(undefined, { month: 'short' })

  return (
    <div className="vz-heat" onMouseLeave={() => set(null)}>
      <div className="vz-heat-grid" style={{ gridTemplateColumns: `44px repeat(7, minmax(0, 1fr))` }}>
        <span />
        {DAYS.map((d, i) => <span key={d} className={`vz-heat-col ${i === hoverCol ? 'on' : ''}`}>{d}</span>)}
        {Array.from({ length: weeks }).map((_, w) => {
          const firstDay = Math.max(1, w * 7 - lead + 1)
          return [
            <span key={`w${w}`} className={`vz-heat-row ${w === hoverRow ? 'on' : ''}`}>{monthShort} {firstDay}</span>,
            ...Array.from({ length: 7 }).map((__, c) => {
              const day = w * 7 + c - lead + 1
              if (day < 1 || day > values.length) return <span key={`${w}-${c}`} className="vz-heat-cell pad" />
              const future = day > today
              const v = values[day - 1]
              return (
                <span
                  key={`${w}-${c}`}
                  className={`vz-heat-cell ${future ? 'future' : ''} ${hover === day ? 'on' : ''} ${day === today ? 'today' : ''}`}
                  style={{ background: future ? undefined : tint(tierOf(v, max)) }}
                  onMouseEnter={() => set(future ? null : day)}
                  title={future ? undefined : `${monthShort} ${day}: ${money(v)}`}
                >
                  <span className="vz-heat-n">{day}</span>
                </span>
              )
            }),
          ]
        })}
      </div>
      <div className="vz-heat-legend">
        <span>Less</span>
        {TIERS.map((_, t) => <i key={t} style={{ background: tint(t) }} />)}
        <span>More</span>
      </div>
    </div>
  )
}
