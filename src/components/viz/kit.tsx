import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Chip } from '@/components/base/badges/chip'
import { useStore } from '../../lib/store'
import { money } from '../../lib/format'
import { Money, type MoneyOpts } from '../Money'
import type { Page } from '../../lib/types'

/**
 * Shared pieces for Kashalo's chart cards: a headline that counts up on load and
 * rolls to the hovered value, a delta chip, a period switcher, and stat tiles
 * that link to the chart on hover.
 */

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (t: number) => 1 - Math.pow(1 - t, 3)

/** Rolls a number to `target`: from zero on first paint, then from wherever it is. */
export function useRoll(target: number, duration = 600) {
  const [shown, setShown] = useState(() => (reduced() ? target : 0))
  const from = useRef(shown)
  useEffect(() => {
    if (reduced()) {
      from.current = target
      setShown(target)
      return
    }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      const v = a + (target - a) * ease(t)
      from.current = v
      setShown(v)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return shown
}

export function pct(cur: number, prev: number): number | null {
  if (!prev) return null
  return ((cur - prev) / Math.abs(prev)) * 100
}

/** "+9.4%" in green, "−3.1%" in red. `goodWhenDown` flips the colours (spending). */
export function DeltaChip({ value, goodWhenDown, suffix }: { value: number | null; goodWhenDown?: boolean; suffix?: string }) {
  if (value === null || !Number.isFinite(value)) return null
  const r = Math.round(value * 10) / 10
  const good = goodWhenDown ? r <= 0 : r >= 0
  return (
    <Chip variant="caption" color={r === 0 ? 'soft' : good ? 'lime' : 'rose'} className="tabular-nums">
      {r > 0 ? '+' : r < 0 ? '−' : ''}{Math.abs(r).toFixed(1)}%{suffix ? ` ${suffix}` : ''}
    </Chip>
  )
}

export function CardTitle({ children, to }: { children: ReactNode; to?: Page }) {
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

/** Title row + count-up headline + delta chip + a quiet line under it. */
export function ChartHead({
  title, to, label, value, format = { cents: false }, delta, goodWhenDown, sub, right,
}: {
  title: ReactNode
  to?: Page
  /** Swaps in above the number while hovering (e.g. the hovered month). */
  label?: ReactNode
  value: number
  /** Money options (rolls with NumberFlow), or a formatter for other kinds of number. */
  format?: MoneyOpts | ((v: number) => string)
  delta?: number | null
  goodWhenDown?: boolean
  sub?: ReactNode
  right?: ReactNode
}) {
  const shown = useRoll(typeof format === 'function' ? value : 0)
  return (
    <div className="vz-head">
      <div className="card-head" style={{ marginBottom: 6 }}>
        <CardTitle to={to}>{title}</CardTitle>
        <span className="spacer" />
        {right}
      </div>
      {label && <div className="vz-label">{label}</div>}
      <div className="vz-figure">
        <span className="vz-number num">{typeof format === 'function' ? format(shown) : <Money value={value} {...format} intro />}</span>
        <DeltaChip value={delta ?? null} goodWhenDown={goodWhenDown} />
      </div>
      {sub && <div className="vz-sub">{sub}</div>}
    </div>
  )
}

/** BoardUI's segmented control as a period pill. */
/** Time range and view pickers on charts: the same segmented toggle as everywhere else. */
export function Period<T extends string>({ value, options, onChange, label = 'Period' }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={o.id === value} className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  )
}

export interface Tile {
  id: string
  label: ReactNode
  value: ReactNode
  color?: string
  icon?: ReactNode
}

/**
 * Stat tiles under a chart: three per row, the last row stretching to fill.
 * Hovering a tile reports its id so the chart can highlight the same series.
 */
export function StatTiles({ tiles, active, onActive }: { tiles: Tile[]; active?: string | null; onActive?: (id: string | null) => void }) {
  const n = tiles.length
  const rem = n % 3
  const span = (i: number) => {
    if (rem === 1 && i === n - 1) return 6
    if (rem === 2 && i >= n - 2) return 3
    return 2
  }
  return (
    <div className="vz-tiles" onMouseLeave={() => onActive?.(null)}>
      {tiles.map((t, i) => (
        <div
          key={t.id}
          className={`vz-tile ${active && active !== t.id ? 'dim' : ''} ${active === t.id ? 'on' : ''}`}
          style={{ gridColumn: `span ${span(i)}` }}
          onMouseEnter={() => onActive?.(t.id)}
          onFocus={() => onActive?.(t.id)}
          tabIndex={onActive ? 0 : undefined}
        >
          <div className="vz-tile-k">
            {t.icon ?? (t.color && <i className="vz-swatch" style={{ background: t.color }} />)}
            <span>{t.label}</span>
          </div>
          <div className="vz-tile-v num">{t.value}</div>
        </div>
      ))}
    </div>
  )
}

/** Axis tick style shared by the Recharts-based cards. */
export const TICK = { fontSize: 11, fill: 'var(--ink-3)', fontFamily: 'var(--font-ui)' }
export const compact = (v: number) => money(v, { compact: true, cents: false })
