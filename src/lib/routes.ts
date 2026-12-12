import { useEffect } from 'react'
import { useStore } from './store'
import type { Page } from './types'

/**
 * Pages live in the address bar as a hash (#/plan, #/accounts), so the back button, refresh and
 * shared links work. A hash needs no server rewrites, so it works the same on localhost, in the
 * preview and in the Mac app.
 */
const SLUGS: Record<Page, string> = {
  new: 'new',
  overview: 'home',
  plan: 'plan',
  accounts: 'accounts',
  contacts: 'contacts',
  ledger: 'ledger',
  balance: 'balance',
  bills: 'bills',
  note: 'note',
  statements: 'statements',
  bank: 'bank',
  settings: 'settings',
  profile: 'profile',
  chats: 'chats',
  notifications: 'notifications',
}
const PAGES = Object.fromEntries(Object.entries(SLUGS).map(([p, s]) => [s, p as Page])) as Record<string, Page>

export const pathOf = (p: Page) => `#/${SLUGS[p] ?? 'home'}`

/** The page a hash points to, or null when it names none. */
export function pageOf(hash: string): Page | null {
  const slug = hash.replace(/^#\/?/, '').split(/[/?]/)[0].toLowerCase()
  if (!slug) return null
  return PAGES[slug] ?? null
}

/** Keeps the address bar and the open page in step, both ways. */
export function useRoutes() {
  useEffect(() => {
    const st = useStore.getState()
    const fromUrl = pageOf(location.hash)
    if (fromUrl && fromUrl !== st.page) st.setPage(fromUrl)
    else if (location.hash !== pathOf(st.page)) history.replaceState(history.state, '', pathOf(st.page))

    const onPop = () => {
      const p = pageOf(location.hash)
      if (p && p !== useStore.getState().page) useStore.getState().setPage(p)
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('hashchange', onPop)
    const unsub = useStore.subscribe((s, prev) => {
      if (s.page === prev.page) return
      if (pageOf(location.hash) !== s.page) history.pushState(null, '', pathOf(s.page))
    })
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('hashchange', onPop)
      unsub()
    }
  }, [])
}
