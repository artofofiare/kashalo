import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

/* Open sheets, oldest first, so only the top one answers Esc and the ones below step back. */
let stack: string[] = []
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f) }
const useStack = () => useSyncExternalStore(subscribe, () => stack)

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
const DURATION = 240
const reduce = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A form panel that slides in from the right. Esc or a click outside closes it (asking first if
 * something was typed), focus stays inside while it's open and goes back where it was after.
 * One sheet can open over another.
 */
export function Sheet({ title, sub, onClose, children, width = 460 }: { title: string; sub?: ReactNode; onClose: () => void; children: ReactNode; width?: number }) {
  const id = useId()
  const all = useStack()
  const depth = all.indexOf(id)
  const top = depth === all.length - 1
  const behind = depth >= 0 && !top
  const panel = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLElement | null>(null)
  const [closing, setClosing] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [asking, setAsking] = useState(false)

  useLayoutEffect(() => {
    back.current = document.activeElement as HTMLElement | null
    stack = [...stack, id]
    emit()
    return () => {
      stack = stack.filter((x) => x !== id)
      emit()
      back.current?.focus?.()
    }
  }, [id])

  // Focus the first field, unless the form already focused one.
  useEffect(() => {
    const p = panel.current
    if (!p || p.contains(document.activeElement)) return
    const first = p.querySelector<HTMLElement>('.sheet-body ' + FOCUSABLE) ?? p.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus({ preventScroll: true })
  }, [])

  const close = useCallback(() => {
    if (closing) return
    if (reduce()) return onClose()
    setClosing(true)
    setTimeout(onClose, DURATION - 20)
  }, [closing, onClose])

  const tryClose = useCallback(() => (dirty ? setAsking(true) : close()), [dirty, close])

  useEffect(() => {
    if (!top) return
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return
        e.preventDefault()
        if (asking) setAsking(false)
        else close()
      }
      if (e.key === 'Tab' && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
        if (!f.length) return
        const first = f[0]
        const last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [top, close, asking])

  return createPortal(
    <div className={`sheet-layer ${closing ? 'closing' : ''} ${behind ? 'behind' : ''}`} style={{ zIndex: 80 + Math.max(0, depth) * 2 }}>
      <div className="sheet-scrim" onMouseDown={() => top && tryClose()} />
      <div
        ref={panel}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width: `min(${width}px, calc(100vw - 16px))` }}
        onInput={() => setDirty(true)}
        // Portals pass React events up to the sheet underneath: keep this sheet’s submits here.
        onSubmit={(e) => e.stopPropagation()}
      >
        <header className="sheet-head">
          <div style={{ minWidth: 0 }}>
            <h2>{title}</h2>
            {sub && <div className="sheet-sub">{sub}</div>}
          </div>
          <span className="spacer" />
          <button className="icon-btn" onClick={close} aria-label="Close"><X size={18} /></button>
        </header>
        {asking && (
          <div className="sheet-ask" role="alert">
            <span>Discard what you typed?</span>
            <span className="spacer" />
            <button className="btn sm" onClick={() => setAsking(false)} autoFocus>Keep editing</button>
            <button className="btn sm danger" onClick={close}>Discard</button>
          </div>
        )}
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
