import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

/*
  Motion primitives, after Affect UI's interaction model:
  one ease-out curve, quick 160–480ms durations, things that stretch and glide
  rather than pop, and nothing at all for people who ask for reduced motion.
*/

export const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * The selected pill of a segmented control. Drop it in as the first child of a `.seg`:
 * it finds the `button.on` beside it and slides there. The edge facing the new option
 * leads and the trailing edge follows, so the pill stretches on the way, then settles.
 */
export function SegPill({ selector = ':scope > button.on, :scope > [aria-selected="true"]', className = 'seg-pill' }: { selector?: string; className?: string } = {}) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const pill = ref.current
    const track = pill?.parentElement
    if (!pill || !track) return
    let last: number | null = null
    const place = (animate: boolean) => {
      const on = track.querySelector<HTMLElement>(selector)
      if (!on) { pill.style.opacity = '0'; return }
      const tr = track.getBoundingClientRect()
      const r = on.getBoundingClientRect()
      const left = r.left - tr.left + track.scrollLeft - track.clientLeft
      const right = track.clientWidth - (left + r.width)
      const movingRight = last !== null && left > last
      pill.style.transitionDuration = !animate || reducedMotion() ? '0ms' : ''
      pill.style.setProperty('--lead', movingRight ? '270ms' : '400ms')
      pill.style.setProperty('--trail', movingRight ? '400ms' : '270ms')
      pill.style.left = `${left}px`
      pill.style.right = `${right}px`
      pill.style.top = `${r.top - tr.top + track.scrollTop - track.clientTop}px`
      pill.style.height = `${r.height}px`
      pill.style.opacity = '1'
      last = left
    }
    place(false)
    track.dataset.pill = ''
    const mo = new MutationObserver(() => place(true))
    mo.observe(track, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-current'] })
    const ro = new ResizeObserver(() => place(false))
    ro.observe(track)
    const down = () => track.setAttribute('data-pressed', '')
    const up = () => track.removeAttribute('data-pressed')
    track.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    return () => { mo.disconnect(); ro.disconnect(); track.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up); delete track.dataset.pill }
  }, [selector])
  return <span ref={ref} className={className} aria-hidden />
}

/* ---------- Rolling numbers ---------- */

const DIGITS = '0123456789'

/**
 * Text with numbers in it ("$48,891", "+20.6%") whose digits roll into place,
 * like an odometer. Rolls up from zero the first time, then from the old value.
 */
export function Roll({ value, className, style, delay = 0 }: { value: string; className?: string; style?: CSSProperties; delay?: number }) {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : value.replace(/\d/g, '0')))
  useEffect(() => {
    if (reducedMotion()) { setShown(value); return }
    const id = window.setTimeout(() => setShown(value), delay)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const chars = [...shown]
  const digitCount = chars.filter((c) => DIGITS.includes(c)).length
  let d = 0
  return (
    <span className={`roll ${className ?? ''}`} style={style} aria-label={value} role="text">
      {chars.map((c, i) => {
        if (!DIGITS.includes(c)) return <span key={`s${i}`} className="roll-sym" aria-hidden>{c}</span>
        const n = Number(c)
        const order = digitCount - d++
        return (
          <span key={`d${chars.length - i}`} className="roll-col" aria-hidden>
            <span className="roll-strip" style={{ transform: `translateY(${-n * 10}%)`, transitionDelay: `${Math.min(order, 8) * 35}ms` }}>
              {DIGITS.split('').map((x) => <span key={x}>{x}</span>)}
            </span>
            <span className="roll-ghost">{c}</span>
          </span>
        )
      })}
    </span>
  )
}

/* ---------- Gliding hover highlight ---------- */

/**
 * One soft highlight per list that glides to whichever row the pointer is on,
 * instead of each row lighting up on its own. Works on any container listed in
 * GLIDE_LISTS; rows keep their own active styles.
 */
const GLIDE_LISTS: [list: string, item: string][] = [
  ['.nav-scroll', '.nav-item, .recent'],
  ['.menu', ':scope > button'],
  ['.nav-fly', '.nav-fly-item'],
  ['.combo-pop', '.combo-opt'],
  ['.kf-suggest', 'button'],
  ['.suggest', 'button'],
  ['.bk-rows', '.acc-row'],
  ['.xfer-list', ':scope > .xfer-wave, :scope > .xfer'],
  ['.bill-list', ':scope > *'],
]

export function useGlide() {
  useEffect(() => {
    if (window.matchMedia('(hover: none)').matches) return
    const glows = new WeakMap<HTMLElement, HTMLElement>()
    const glowOf = (list: HTMLElement) => {
      let g = glows.get(list)
      if (!g || !list.contains(g)) {
        g = document.createElement('span')
        g.className = 'glide'
        g.setAttribute('aria-hidden', 'true')
        list.prepend(g)
        glows.set(list, g)
        list.classList.add('has-glide')
      }
      return g
    }
    const move = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null
      if (!t?.closest) return
      for (const [ls, is] of GLIDE_LISTS) {
        const list = t.closest<HTMLElement>(ls)
        if (!list) continue
        const item = [...list.querySelectorAll<HTMLElement>(is)].find((el) => el.contains(t))
        const g = glowOf(list)
        if (!item || item.classList.contains('active') || item.classList.contains('on') || (item as HTMLButtonElement).disabled) {
          g.style.opacity = '0'
          return
        }
        const lr = list.getBoundingClientRect()
        const r = item.getBoundingClientRect()
        const y = r.top - lr.top + list.scrollTop
        const x = r.left - lr.left + list.scrollLeft
        const fresh = g.style.opacity !== '1'
        if (fresh || reducedMotion()) g.style.transition = 'none'
        g.style.transform = `translate(${x}px, ${y}px)`
        g.style.width = `${r.width}px`
        g.style.height = `${r.height}px`
        if (fresh) { void g.offsetWidth; g.style.transition = '' }
        g.style.opacity = '1'
        return
      }
    }
    const leave = (e: PointerEvent) => {
      const t = e.target as HTMLElement
      for (const [ls] of GLIDE_LISTS) {
        if (t.matches?.(ls)) { const g = glows.get(t); if (g) g.style.opacity = '0' }
      }
    }
    document.addEventListener('pointerover', move)
    document.addEventListener('pointerout', (e) => {
      const to = e.relatedTarget as HTMLElement | null
      for (const [ls] of GLIDE_LISTS) {
        const from = (e.target as HTMLElement).closest?.(ls) as HTMLElement | null
        if (from && (!to || !from.contains(to))) { const g = glows.get(from); if (g) g.style.opacity = '0' }
      }
    })
    document.addEventListener('pointerleave', leave, true)
    return () => {
      document.removeEventListener('pointerover', move)
      document.removeEventListener('pointerleave', leave, true)
    }
  }, [])
}

/* ---------- Tooltips ---------- */

/**
 * Every `title` on a button or link becomes a small dark label (light in dark mode)
 * that drifts 3px out of its trigger. It waits 500ms on hover, shows at once on
 * keyboard focus, and neighbours open instantly within 300ms of the last one closing.
 */
export function useTooltips() {
  useEffect(() => {
    if (window.matchMedia('(hover: none)').matches) return
    const tip = document.createElement('div')
    tip.className = 'tip'
    tip.setAttribute('role', 'tooltip')
    tip.id = 'k-tip'
    document.body.appendChild(tip)
    let timer = 0
    let current: HTMLElement | null = null
    let closedAt = 0
    const SEL = 'button[title], a[title], [role="button"][title], [data-tip], .nav-mic[title], span[title].badge'

    const adopt = (el: HTMLElement) => {
      const t = el.getAttribute('title')
      if (t) { el.dataset.tip = t; el.removeAttribute('title'); if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', t) }
      return el.dataset.tip
    }
    const show = (el: HTMLElement, instant: boolean) => {
      const text = el.dataset.tip
      if (!text || !el.isConnected) return
      // Labels that only repeat what the button already says add nothing.
      if (el.textContent?.trim() === text.trim()) return
      current = el
      tip.textContent = text
      if (instant || reducedMotion()) tip.dataset.instant = ''
      else delete tip.dataset.instant
      tip.dataset.open = ''
      const r = el.getBoundingClientRect()
      const tr = tip.getBoundingClientRect()
      const below = r.top < 44
      const side = r.left < 70 && el.closest('.nav') ? 'right' : below ? 'bottom' : 'top'
      let x = r.left + r.width / 2 - tr.width / 2
      let y = side === 'top' ? r.top - tr.height - 8 : r.bottom + 8
      if (side === 'right') { x = r.right + 10; y = r.top + r.height / 2 - tr.height / 2 }
      x = Math.max(8, Math.min(window.innerWidth - tr.width - 8, x))
      tip.dataset.side = side
      tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
      el.setAttribute('aria-describedby', 'k-tip')
    }
    const hide = () => {
      clearTimeout(timer)
      if (current) { current.removeAttribute('aria-describedby'); closedAt = Date.now() }
      current = null
      delete tip.dataset.open
    }
    const over = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest?.(SEL) as HTMLElement | null
      if (!el || el === current) return
      if (!adopt(el)) return
      hide()
      const instant = Date.now() - closedAt < 300
      if (instant) show(el, true)
      else timer = window.setTimeout(() => show(el, false), 500)
    }
    const out = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest?.(SEL)
      const to = e.relatedTarget as HTMLElement | null
      if (el && (!to || !el.contains(to))) hide()
    }
    const focus = (e: FocusEvent) => {
      const el = (e.target as HTMLElement).closest?.(SEL) as HTMLElement | null
      if (el && adopt(el) && (e.target as HTMLElement).matches(':focus-visible')) show(el, false)
    }
    document.addEventListener('pointerover', over)
    document.addEventListener('pointerout', out)
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', hide)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('keydown', (e) => e.key === 'Escape' && hide())
    return () => {
      document.removeEventListener('pointerover', over)
      document.removeEventListener('pointerout', out)
      document.removeEventListener('pointerdown', hide, true)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('focusout', hide)
      window.removeEventListener('scroll', hide, true)
      tip.remove()
    }
  }, [])
}

/** Shimmering status text, used while Kash works ("Thinking…"). */
export function Shimmer({ children }: { children: string }) {
  return <span className="shimmer" data-text={children}>{children}</span>
}

/** Whether the app is in dark mode right now (follows the theme switch live). */
export function useDark() {
  const read = () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
  const [dark, setDark] = useState(read)
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(read()))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [])
  return dark
}
