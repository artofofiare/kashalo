import { useSyncExternalStore } from 'react'
import { create } from 'zustand'

/**
 * Three layouts: phone (under 700px wide), tablet (700 to 1099px) and desktop. Phones get a
 * bottom tab bar and Kash as a full-screen sheet; tablets get the slim rail and Kash as a drawer.
 */
export type Viewport = 'phone' | 'tablet' | 'desktop'

const PHONE = '(max-width: 699.98px)'
const TABLET = '(max-width: 1099.98px)'

function read(): Viewport {
  if (typeof matchMedia === 'undefined') return 'desktop'
  if (matchMedia(PHONE).matches) return 'phone'
  if (matchMedia(TABLET).matches) return 'tablet'
  return 'desktop'
}

function subscribe(cb: () => void) {
  if (typeof matchMedia === 'undefined') return () => {}
  const a = matchMedia(PHONE)
  const b = matchMedia(TABLET)
  a.addEventListener('change', cb)
  b.addEventListener('change', cb)
  return () => {
    a.removeEventListener('change', cb)
    b.removeEventListener('change', cb)
  }
}

export const viewport = read
export const useViewport = () => useSyncExternalStore(subscribe, read, () => 'desktop' as Viewport)
/** Phone or tablet: Kash floats over the page instead of sitting beside it. */
export const isCompact = () => read() !== 'desktop'

/** Small screens' own UI state, never saved: the More sheet and the tablet sidebar overlay. */
export const useShellUI = create<{ more: boolean; navOpen: boolean; setMore: (v: boolean) => void; setNavOpen: (v: boolean) => void }>((set) => ({
  more: false,
  navOpen: false,
  setMore: (more) => set({ more }),
  setNavOpen: (navOpen) => set({ navOpen }),
}))
