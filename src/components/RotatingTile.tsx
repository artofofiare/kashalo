import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export interface TileSlide {
  key: string
  icon: LucideIcon
  /** Colour token for the icon chip. */
  c: string
  label: string
  body: ReactNode
  onOpen: () => void
}

/**
 * A Home tile that takes turns showing a few things: every ~8s it crossfades to the next.
 * Hovering or focusing it holds the current one; the dots pick one directly.
 */
export function RotatingTile({ slides, offset = 0, every = 8000 }: { slides: TileSlide[]; offset?: number; every?: number }) {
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
      className="soft-tile rot-tile"
      role="group"
      aria-roledescription="carousel"
      aria-label={cur.label}
      onMouseEnter={() => (hold.current = true)}
      onMouseLeave={() => (hold.current = false)}
      onFocus={() => (hold.current = true)}
      onBlur={() => (hold.current = false)}
    >
      <button className="rot-hit" onClick={cur.onOpen} aria-label={`Open ${cur.label}`} />
      <div className="rot-stage" aria-live="polite">
        {slides.map((s, k) => (
          <div key={s.key} className={`rot-slide ${k === i ? 'on' : ''}`} aria-hidden={k !== i}>
            <span className="soft-icon" style={{ ['--c' as string]: s.c }}><s.icon size={22} strokeWidth={1.6} /></span>
            <span className="soft-text">{s.body}</span>
          </div>
        ))}
      </div>
      <div className="rot-foot">
        <span className="soft-foot">{cur.label}</span>
        {n > 1 && (
          <span className="rot-dots">
            {slides.map((s, k) => (
              <button key={s.key} className={k === i ? 'on' : ''} aria-label={`Show ${s.label}`} aria-current={k === i} onClick={() => setI(k)} />
            ))}
          </span>
        )}
      </div>
    </div>
  )
}
