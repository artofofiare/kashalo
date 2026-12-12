import { useEffect, useRef, useState, type CSSProperties } from 'react'

/* ==========================================================================
   Small pieces of motion used across the app (after transitions.dev's free set):
   sliding tab pills, a success check, a dot-matrix loader and a magnetic slider.
   ========================================================================== */

/**
 * Tabs sliding: every segmented toggle (.seg, .kind-pick) gets one pill that glides to the
 * chosen option, instead of each option lighting up on its own. Runs once for the whole app.
 */
export function useSlidingPills() {
  useEffect(() => {
    const SEL = '.seg, .kind-pick'
    const ON = ':scope > button.on, :scope > [aria-selected="true"], :scope > [aria-checked="true"]'
    const place = (box: HTMLElement) => {
      let pill = box.querySelector<HTMLElement>(':scope > .seg-pill')
      const fresh = !pill
      if (!pill) {
        pill = document.createElement('span')
        pill.className = 'seg-pill'
        pill.setAttribute('aria-hidden', 'true')
        box.appendChild(pill)
        box.classList.add('has-pill')
      }
      const on = box.querySelector<HTMLElement>(ON)
      if (!on) { pill.style.opacity = '0'; return }
      if (fresh) pill.style.transition = 'none'
      pill.style.opacity = '1'
      pill.style.width = `${on.offsetWidth}px`
      pill.style.height = `${on.offsetHeight}px`
      pill.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`
      if (fresh) { void pill.offsetWidth; pill.style.transition = '' }
    }
    let queued = false
    const all = () => {
      if (queued) return
      queued = true
      requestAnimationFrame(() => { queued = false; document.querySelectorAll<HTMLElement>(SEL).forEach(place) })
    }
    all()
    const mo = new MutationObserver(all)
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-checked'] })
    window.addEventListener('resize', all)
    document.fonts?.ready.then(all).catch(() => {})
    return () => { mo.disconnect(); window.removeEventListener('resize', all) }
  }, [])
}

/** Success check: arrives out of a blur with a quarter turn, then the tick draws itself. */
export function SuccessCheck({ size = 18 }: { size?: number }) {
  return (
    <svg className="success-check" width={size} height={size} viewBox="0 0 20 20" aria-hidden>
      <circle cx="10" cy="10" r="10" className="sc-disc" />
      <path d="M5.6 10.4 8.6 13.2 14.4 7" className="sc-tick" pathLength={1} />
    </svg>
  )
}

/** Matrix dot loader: sixteen dots pulsing through four patterns while Kash works. */
const PATTERNS: ((r: number, c: number) => number)[] = [
  (r, c) => (r + c) * 90, // diagonal sweep
  (r, c) => (r === 0 || r === 3 || c === 0 || c === 3 ? 0 : 300), // outer ring, then the core
  (r) => r * 120, // rows falling
  (r, c) => Math.round(Math.hypot(r - 1.5, c - 1.5) * 150), // ripple from the centre
]
export function DotMatrix({ label = 'Kash is thinking' }: { label?: string }) {
  const [p, setP] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setP((x) => (x + 1) % PATTERNS.length), 1800)
    return () => clearInterval(t)
  }, [])
  return (
    <span className="dot-matrix" role="status" aria-label={label}>
      <span className="dm-grid" key={p}>
        {Array.from({ length: 16 }, (_, i) => {
          const r = Math.floor(i / 4)
          const c = i % 4
          return <i key={i} style={{ animationDelay: `${PATTERNS[p](r, c)}ms` }} />
        })}
      </span>
    </span>
  )
}

/**
 * Magnetic slider: drag freely; near a stop the thumb leans in, and on release it springs to
 * the nearest stop. Arrow keys move one stop at a time.
 */
export function MagneticSlider({ value, onChange, min = 0, max = 100, limit = max, step = 5, label, color = 'var(--ink)' }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number
  /** The highest value allowed right now (e.g. what is left of 100%). The track past it is shown as taken. */
  limit?: number; step?: number; label: string; color?: string
}) {
  const track = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const cap = Math.max(min, Math.min(max, limit))
  const clamp = (v: number) => Math.min(cap, Math.max(min, v))
  // Snap to the nearest stop, but never past the cap (the cap itself is a valid resting place).
  const snap = (v: number) => {
    const s = Math.round(v / step) * step
    return clamp(s > cap ? (cap - v < s - cap ? cap : Math.floor(cap / step) * step) : s)
  }
  const fromX = (x: number) => {
    const r = track.current!.getBoundingClientRect()
    return clamp(min + ((x - r.left) / r.width) * (max - min))
  }
  // While dragging, within a third of a step of a stop the thumb is pulled most of the way onto it.
  const magnet = (v: number) => {
    const s = snap(v)
    const d = v - s
    return Math.abs(d) < step / 3 ? s + d * 0.35 : v
  }
  const shown = drag === null ? clamp(value) : magnet(drag)
  const pct = ((shown - min) / (max - min)) * 100
  const stops = Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step)
  return (
    <div
      className={`mag-slider ${drag !== null ? 'dragging' : ''}`}
      style={{ '--p': `${pct}%`, '--c': color } as CSSProperties}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={cap}
      aria-valuenow={Math.round(value)}
      aria-valuetext={`${Math.round(value)}%`}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onChange(snap(value + step)) }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onChange(snap(value - step)) }
        if (e.key === 'Home') { e.preventDefault(); onChange(min) }
        if (e.key === 'End') { e.preventDefault(); onChange(cap) }
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        const v = fromX(e.clientX)
        setDrag(v); onChange(Math.round(v))
      }}
      onPointerMove={(e) => {
        if (drag === null) return
        const v = fromX(e.clientX)
        setDrag(v)
        if (Math.round(v) !== Math.round(value)) onChange(Math.round(v))
      }}
      onPointerUp={() => { if (drag !== null) { onChange(snap(drag)); setDrag(null) } }}
      onPointerCancel={() => setDrag(null)}
    >
      <div className="mag-track" ref={track}>
        {cap < max && <div className="mag-taken" style={{ left: `${((cap - min) / (max - min)) * 100}%` }} title="Given to other buckets" />}
        <div className="mag-fill" />
        {stops.map((s) => <i key={s} className={`mag-stop ${s <= shown ? 'on' : ''} ${s > cap ? 'off' : ''}`} style={{ left: `${((s - min) / (max - min)) * 100}%` }} />)}
        <div className="mag-thumb" />
      </div>
    </div>
  )
}

/**
 * Sizes a card marked data-align-to="x" from the card marked data-align-anchor="x" in the next
 * column: its bottom lines up with the anchor's bottom when the cards above leave room for that,
 * and otherwise it takes the anchor's height. Call once in the page that holds both.
 */
export function useBottomAlign(deps: unknown[] = [], minimum = 320) {
  useEffect(() => {
    let frame = 0
    const fit = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        document.querySelectorAll<HTMLElement>('[data-align-to]').forEach((el) => {
          const anchor = document.querySelector<HTMLElement>(`[data-align-anchor="${el.dataset.alignTo}"]`)
          if (!anchor) return
          const a = anchor.getBoundingClientRect()
          const r = el.getBoundingClientRect()
          const sideBySide = Math.abs(a.left - r.left) > 20
          let next = ''
          if (sideBySide) {
            const toBottom = Math.round(a.bottom - r.top)
            next = `${toBottom >= minimum ? toBottom : Math.round(a.height)}px`
          }
          if (el.style.height !== next) el.style.height = next
        })
      })
    }
    const ro = new ResizeObserver(fit)
    document.querySelectorAll<HTMLElement>('[data-align-anchor]').forEach((a) => {
      ro.observe(a)
      // Cards above the aligned one change where it starts.
      a.closest('.grid')?.querySelectorAll<HTMLElement>('.card').forEach((c) => { if (!c.hasAttribute('data-align-to')) ro.observe(c) })
    })
    window.addEventListener('resize', fit)
    fit()
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); cancelAnimationFrame(frame) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}
