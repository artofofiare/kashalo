import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export interface TileChart {
  /** The line, oldest first. */
  values: number[]
  /** A dashed reference line: one level, or a second series of the same length. */
  base?: number | (number | undefined)[]
  /** Mono label above the last point, e.g. "+8.2%". */
  tag?: string
  /** Mono label at the end of the dashed line. */
  baseTag?: string
  /** Where the line ends along the chart (0–1), for a month only partly gone. */
  upTo?: number
}

export interface TileSlide {
  key: string
  icon?: LucideIcon
  /** Colour token, kept for callers; the glass tone comes from the tile. */
  c?: string
  label: string
  /** Small line at the top centre, e.g. "Net worth · +3.2% in 3 months". */
  top?: string
  /** The big word on the right. */
  word: string
  body: ReactNode
  chart?: TileChart
  onOpen: () => void
}

export type TileTone = 'grow' | 'reserve' | 'spend'

const W = 200
const H = 80

/** Thin white line with a soft fill under it, a glowing end point and mono labels. */
function GlassChart({ chart, id }: { chart: TileChart; id: string }) {
  const vals = chart.values.filter((v) => Number.isFinite(v))
  if (vals.length < 2) return null
  const baseArr = Array.isArray(chart.base) ? chart.base.filter((v): v is number => v !== undefined && Number.isFinite(v)) : chart.base !== undefined ? [chart.base] : []
  const all = [...vals, ...baseArr]
  let lo = Math.min(...all)
  let hi = Math.max(...all)
  if (hi - lo < 1e-6) { hi += 1; lo -= 1 }
  const pad = (hi - lo) * 0.12
  lo -= pad
  hi += pad
  const span = chart.upTo ?? 1
  const x = (i: number, n: number) => (i / Math.max(1, n - 1)) * W * span
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H
  const pts = vals.map((v, i) => [x(i, vals.length), y(v)] as const)
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${H} L0 ${H} Z`
  let base = ''
  if (Array.isArray(chart.base)) {
    const arr = chart.base
    const b = arr.map((v, i) => (v === undefined ? null : [(i / Math.max(1, arr.length - 1)) * W, y(v)] as const)).filter(Boolean) as (readonly [number, number])[]
    base = b.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ')
  } else if (chart.base !== undefined) {
    base = `M0 ${y(chart.base).toFixed(1)} L${W} ${y(chart.base).toFixed(1)}`
  }
  const [ex, ey] = pts[pts.length - 1]
  const baseEnd = Array.isArray(chart.base) ? chart.base.filter((v) => v !== undefined).at(-1) : chart.base
  return (
    <div className="aura-chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id={`af-${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.32" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className="aura-area" d={area} fill={`url(#af-${id})`} />
        <line className="aura-drop" x1={ex} x2={ex} y1={ey} y2={H} />
        {base && <path className="aura-base" d={base} vectorEffect="non-scaling-stroke" />}
        <path className="aura-line" d={line} pathLength={1} vectorEffect="non-scaling-stroke" />
      </svg>
      <i className="aura-dot" style={{ left: `${(ex / W) * 100}%`, top: `${(ey / H) * 100}%` }} />
      {chart.tag && <span className="aura-tag" style={{ left: `${(ex / W) * 100}%`, top: `${(ey / H) * 100}%` }}>{chart.tag}</span>}
      {chart.baseTag && baseEnd !== undefined && <span className="aura-tag base" style={{ top: `${(y(baseEnd) / H) * 100}%` }}>{chart.baseTag}</span>}
    </div>
  )
}

/**
 * A Home tile in frosted glass over a soft colour field: a small line at the top, the sentence on
 * the left, one big word on the right and a thin line chart below. Every ~8s it crossfades to the
 * next slide; hovering or focusing holds it, and the dots pick one directly.
 */
export function RotatingTile({ slides, tone, offset = 0, every = 8000 }: { slides: TileSlide[]; tone: TileTone; offset?: number; every?: number }) {
  const [i, setI] = useState(0)
  const hold = useRef(false)
  const n = slides.length
  useEffect(() => {
    if (n < 2) return
    // Tiles start a little apart so they don't all change at once.
    let t: ReturnType<typeof setInterval> | undefined
    const start = setTimeout(() => {
      t = setInterval(() => { if (!hold.current && document.visibilityState === 'visible') setI((x) => (x + 1) % n) }, every)
    }, offset)
    return () => { clearTimeout(start); if (t) clearInterval(t) }
  }, [n, every, offset])
  const cur = slides[Math.min(i, n - 1)]
  if (!cur) return null
  return (
    <div
      className={`aura-tile tone-${tone}`}
      role="group"
      aria-roledescription="carousel"
      aria-label={cur.label}
      onMouseEnter={() => (hold.current = true)}
      onMouseLeave={() => (hold.current = false)}
      onFocus={() => (hold.current = true)}
      onBlur={() => (hold.current = false)}
    >
      <span className="aura-field" aria-hidden><i /><i /><i /></span>
      <button className="rot-hit" onClick={cur.onOpen} aria-label={`Open ${cur.label}`} />
      <div className="aura-stage" aria-live="polite">
        {slides.map((s, k) => (
          <div key={s.key} className={`aura-slide ${k === i ? 'on' : ''}`} aria-hidden={k !== i}>
            <div className="aura-top">{s.top ?? s.label}</div>
            <div className="aura-mid">
              <p className="aura-copy">{s.body}</p>
              <span className="aura-word">{s.word}</span>
            </div>
            {s.chart ? <GlassChart chart={s.chart} id={`${tone}-${s.key}`} /> : <div className="aura-chart" />}
          </div>
        ))}
      </div>
      {n > 1 && (
        <span className="aura-dots">
          {slides.map((s, k) => (
            <button key={s.key} className={k === i ? 'on' : ''} aria-label={`Show ${s.label}`} aria-current={k === i} onClick={() => setI(k)} />
          ))}
        </span>
      )}
    </div>
  )
}
