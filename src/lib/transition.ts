import { flushSync } from 'react-dom'

type VTDocument = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void>; ready?: Promise<void>; updateCallbackDone?: Promise<void> } }

/**
 * Runs a layout change (dock, expand, show/hide the panel) as one smooth transition.
 * Uses the View Transitions API where the browser has it; elsewhere the panel's own CSS
 * width transition does the work. Honours reduced motion.
 */
export function smoothly(update: () => void) {
  const doc = document as VTDocument
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!doc.startViewTransition || reduce || document.hidden) {
    update()
    return
  }
  const root = document.documentElement
  root.classList.add('vt')
  const done = () => root.classList.remove('vt')
  const t = doc.startViewTransition(() => flushSync(update))
  // A transition interrupted by the next one rejects these; that is expected, not an error.
  t.ready?.catch(() => {})
  t.updateCallbackDone?.catch(() => {})
  t.finished.catch(() => {}).finally(done)
  setTimeout(done, 700) // background tabs can hold the transition open; never leave the flag stuck
}
