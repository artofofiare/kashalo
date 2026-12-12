import { useEffect } from 'react'
import { useStore } from '../lib/store'
import { SuccessCheck } from './motionKit'

// Toasts that report a problem don't get the success check.
const PROBLEM = /^(couldn|can’t|can't|cannot|something went wrong|no |not |that )|failed|error|wrong/i

export function Toast() {
  const toast = useStore((s) => s.toast)
  const dismiss = useStore((s) => s.dismissToast)
  const undo = useStore((s) => s.undo)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(dismiss, 4500)
    return () => clearTimeout(t)
  }, [toast, dismiss])
  if (!toast) return null
  return (
    <div className="toast" role="status" key={toast.id}>
      {!PROBLEM.test(toast.text) && <SuccessCheck />}
      <span>{toast.text}</span>
      {toast.undoable && <button onClick={undo}>Undo</button>}
    </div>
  )
}
