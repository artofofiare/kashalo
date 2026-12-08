import { useEffect, useState } from 'react'

export interface RingDatum {
  id: string
  label: string
  value: number
  color: string
}

const SWEEP = 270 // degrees; the open quarter (top-left) carries the names

function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const p = (a: number) => {
    const rad = ((a - 90) * Math.PI) / 180
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)]
  }
  const [x1, y1] = p(from)
  const [x2, y2] = p(to)
  const large = to - from > 180 ? 1 : 0
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`
}

/**
 * Concentric rounded rings, one per category, each over its own track and
 * filled in proportion to the largest. Names sit in the open quarter at the
 * start of each ring. `active` dims every ring but one; hover reports the id.
 */
export function RadialRings({
  data, size = 236, active, onActive, center,
}: {
  data: RingDatum[]
  size?: number
  active?: string | null
  onActive?: (id: string | null) => void
  center?: React.ReactNode
}) {
  const [grow, setGrow] = useState(0)
  useEffect(() => {
    const id = requestAnimationFrame(() => setGrow(1))
    return () => cancelAnimationFrame(id)
  }, [])
  const max = Math.max(...data.map((d) => d.value), 1)
  const c = size / 2
  const stroke = Math.max(8, Math.min(14, (size * 0.36) / Math.max(data.length, 1) - 4))
  const gap = 5
  return (
    <div className="vz-rings" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label="Spending by category">
        {data.map((d, i) => {
          const r = c - stroke / 2 - i * (stroke + gap) - 2
          if (r <= stroke) return null
          const len = (2 * Math.PI * r * SWEEP) / 360
          const frac = (d.value / max) * grow
          const dim = active && active !== d.id
          return (
            <g
              key={d.id}
              onMouseEnter={() => onActive?.(d.id)}
              onMouseLeave={() => onActive?.(null)}
              style={{ opacity: dim ? 0.25 : 1, transition: 'opacity 150ms ease', cursor: 'default' }}
            >
              <path d={arc(c, c, r, 0, SWEEP)} fill="none" stroke="var(--sunken)" strokeWidth={stroke} strokeLinecap="round" />
              <path
                d={arc(c, c, r, 0, SWEEP)}
                fill="none"
                stroke={d.color}
                strokeWidth={stroke}
                strokeLinecap="round"
                strokeDasharray={`${Math.max(0.001, frac * len)} ${len + 20}`}
                style={{ transition: 'stroke-dasharray 700ms cubic-bezier(0.2,0.8,0.2,1)' }}
              >
                <title>{d.label}</title>
              </path>
              <text x={c - 6} y={c - r + 3.5} textAnchor="end" className="vz-ring-label" style={{ fontWeight: active === d.id ? 500 : 400 }}>
                {d.label}
              </text>
            </g>
          )
        })}
      </svg>
      {center && <div className="vz-rings-center">{center}</div>}
    </div>
  )
}
