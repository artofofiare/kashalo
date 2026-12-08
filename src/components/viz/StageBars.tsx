import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { money } from '../../lib/format'

export interface StageRow {
  id: string
  label: string
  value: number
  color: string
  icon?: ReactNode
  sub?: string
  /** Smaller rows nested inside this one (e.g. the banks in a plan bucket), shown on hover or focus. */
  items?: { id: string; label: string; value: number; color?: string; icon?: ReactNode }[]
}

/**
 * Pill rows whose widths grow in on load: name (and a 14px icon) inside the pill
 * on the left, value and share on the right. Hovering a row dims the others and shows
 * what's inside it in a small card; clicking still opens the page.
 */
export function StageBars({ rows, total, onOpen, active, onActive }: { rows: StageRow[]; total?: number; onOpen?: (id: string) => void; active?: string | null; onActive?: (id: string | null) => void }) {
  const [grow, setGrow] = useState(false)
  const [hover, setHover] = useState<string | null>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => setGrow(true))
    return () => cancelAnimationFrame(id)
  }, [])
  const on = active ?? hover
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1)
  const sum = total ?? rows.reduce((x, r) => x + Math.abs(r.value), 0)
  const set = (id: string | null) => {
    setHover(id)
    onActive?.(id)
  }
  return (
    <div className="vz-stage" onMouseLeave={() => set(null)}>
      {rows.map((r, i) => {
        const w = Math.max(8, (Math.abs(r.value) / max) * 100)
        const share = sum ? (Math.abs(r.value) / sum) * 100 : 0
        const Tag = onOpen ? 'button' : 'div'
        return (
          <Tag
            key={r.id}
            className={`vz-stage-row ${on && on !== r.id ? 'dim' : ''}`}
            onMouseEnter={() => set(r.id)}
            onFocus={() => set(r.id)}
            onClick={onOpen ? () => onOpen(r.id) : undefined}
          >
            <span className="vz-stage-track">
              <span
                className="vz-stage-pill"
                style={{ width: grow ? `${w}%` : '0%', background: `color-mix(in srgb, ${r.color} 16%, var(--surface))`, transitionDelay: `${i * 40}ms`, ['--c' as string]: r.color }}
              />
              <span className="vz-stage-name">
                {r.icon}
                <span>{r.label}</span>
              </span>
            </span>
            <span className="vz-stage-v num">{money(r.value, { cents: false })}</span>
            <span className="vz-stage-share num">{share.toFixed(0)}%</span>
            {(r.items?.length || r.sub) && (
              <span className={`vz-stage-pop ${on === r.id ? 'open' : ''}`} role="tooltip">
                <span className="vz-pop-head">{r.label}{r.sub && <span className="tiny faint">{r.sub}</span>}</span>
                {r.items?.map((it) => (
                  <span key={it.id} className="vz-stage-item">
                    {it.icon ?? <i className="dot" style={{ background: it.color ?? r.color }} />}
                    <span className="nm">{it.label}</span>
                    <span className="num">{money(it.value, { cents: false })}</span>
                  </span>
                ))}
              </span>
            )}
          </Tag>
        )
      })}
    </div>
  )
}
