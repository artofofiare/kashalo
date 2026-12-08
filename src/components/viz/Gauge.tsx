import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

export interface GaugePart {
  id: string
  label: string
  value: number
  color: string
}

const SEGMENTS = 28

/**
 * A half-circle speedometer made of short stacked segments. Each part claims a run
 * of segments in proportion to its value; the centre shows the first part's share.
 */
export function Gauge({ parts, width = 240, center, active, onActive }: { parts: GaugePart[]; width?: number; center?: ReactNode; active?: string | null; onActive?: (id: string | null) => void }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(SEGMENTS)
    let i = 0
    const t = window.setInterval(() => {
      i += 1
      setShown(i)
      if (i >= SEGMENTS) window.clearInterval(t)
    }, 18)
    return () => window.clearInterval(t)
  }, [])
  const total = parts.reduce((x, p) => x + p.value, 0)
  // Hand out segments by largest remainder so they always add up to SEGMENTS.
  const raw = parts.map((p) => (total ? (p.value / total) * SEGMENTS : 0))
  const counts = raw.map(Math.floor)
  let left = (total ? SEGMENTS : 0) - counts.reduce((a, b) => a + b, 0)
  raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f).forEach(({ i }) => {
    if (left > 0) {
      counts[i] += 1
      left -= 1
    }
  })
  const owner: (GaugePart | null)[] = []
  parts.forEach((p, i) => { for (let n = 0; n < counts[i]; n++) owner.push(p) })
  while (owner.length < SEGMENTS) owner.push(null)

  const h = width / 2 + 8
  const cx = width / 2
  const cy = width / 2
  const R = width / 2 - 6
  const r = R - 22
  const step = 180 / SEGMENTS
  const pad = 1.4
  const seg = (i: number) => {
    const a0 = (180 + i * step + pad / 2) * (Math.PI / 180)
    const a1 = (180 + (i + 1) * step - pad / 2) * (Math.PI / 180)
    const P = (rad: number, a: number) => `${cx + rad * Math.cos(a)},${cy + rad * Math.sin(a)}`
    return `M${P(R, a0)} A${R},${R} 0 0 1 ${P(R, a1)} L${P(r, a1)} A${r},${r} 0 0 0 ${P(r, a0)} Z`
  }
  return (
    <div className="vz-gauge" style={{ width, height: h }}>
      <svg viewBox={`0 0 ${width} ${h}`} width={width} height={h} role="img" aria-label={parts.map((p) => `${p.label} ${((p.value / (total || 1)) * 100).toFixed(0)}%`).join(', ')}>
        {owner.map((p, i) => (
          <path
            key={i}
            d={seg(i)}
            fill={p && i < shown ? p.color : 'var(--sunken)'}
            fillOpacity={p && active && active !== p.id ? 0.25 : 1}
            strokeLinejoin="round"
            onMouseEnter={() => p && onActive?.(p.id)}
            onMouseLeave={() => onActive?.(null)}
            style={{ transition: 'fill-opacity 150ms ease, fill 120ms ease' }}
          />
        ))}
      </svg>
      {center && <div className="vz-gauge-center">{center}</div>}
    </div>
  )
}
