import { useEffect, useState } from 'react'
import { CircleCheck, RotateCcw, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { reducedMotion } from './motion'

const LIFE = 4500

/** One toast at a time: a card that blurs up from the bottom, with a quiet countdown and Undo. */
export function Toast() {
  const toast = useStore((s) => s.toast)
  const dismiss = useStore((s) => s.dismissToast)
  const undo = useStore((s) => s.undo)
  // Keep the last toast on screen while it animates out.
  const [shown, setShown] = useState(toast)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (toast) { setShown(toast); setLeaving(false); return }
    if (!shown) return
    if (reducedMotion()) { setShown(null); return }
    setLeaving(true)
    const t = setTimeout(() => { setShown(null); setLeaving(false) }, 200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast])
  const [hover, setHover] = useState(false)
  useEffect(() => {
    if (!toast || hover) return
    const t = setTimeout(dismiss, LIFE)
    return () => clearTimeout(t)
  }, [toast, dismiss, hover])
  if (!shown) return null
  return (
    <div key={shown.id} className={`toast ${leaving ? 'leaving' : ''}`} role="status" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <CircleCheck size={16} strokeWidth={1.8} className="toast-icon" />
      <span>{shown.text}</span>
      {shown.undoable && <button onClick={undo}><RotateCcw size={12} style={{ marginRight: 5, verticalAlign: -1 }} />Undo</button>}
      <button className="toast-x" aria-label="Dismiss" onClick={dismiss}><X size={14} /></button>
      <span className="toast-timer" aria-hidden><span key={`${shown.id}${hover}`} style={{ animationDuration: `${LIFE}ms` }} /></span>
    </div>
  )
}
