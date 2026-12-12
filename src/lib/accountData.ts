import { create } from 'zustand'
import { useStore, emptyData } from './store'
import { useChat } from '../ai/chat'
import { API, auth, initAuth, useAuth, type Session } from './auth'

/**
 * Each signed-in account keeps its own data, under its own key in this browser and, when the
 * Kashalo server is running, on the server too. Guests use the original keys, so nothing changes
 * for someone who never signs in.
 */

export const GUEST_DATA = 'kashalo:data:v1'
export const GUEST_CHAT = 'kashalo:chat:v1'
export const dataKey = (userId?: string | null) => (userId ? `${GUEST_DATA}:u:${userId}` : GUEST_DATA)
export const chatKey = (userId?: string | null) => (userId ? `${GUEST_CHAT}:u:${userId}` : GUEST_CHAT)

interface Saved { state: Record<string, unknown>; version: number }

export function readSaved(key: string): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null')
    return v && typeof v === 'object' && v.state && typeof v.state === 'object' ? v : null
  } catch { return null }
}

/** True when a saved state holds anything the person added (or the sample data). */
export function hasData(state: Record<string, unknown> | null | undefined) {
  if (!state) return false
  const list = (k: string) => Array.isArray(state[k]) && (state[k] as unknown[]).length > 0
  const note = state.note as { text?: string } | undefined
  return list('accounts') || list('transactions') || list('loans') || list('incomes') || !!note?.text?.trim() || !!state.plan
}

/** Where the account's data stands with the server, for Settings. */
export const useSync = create<{ status: 'off' | 'saving' | 'saved' | 'offline'; at: string | null }>(() => ({ status: 'off', at: null }))

let switching = false
let lastSent = ''
let timer: ReturnType<typeof setTimeout> | null = null

const savedState = () => {
  const part = useStore.persist.getOptions().partialize
  const s = useStore.getState()
  return (part ? part(s) : s) as Record<string, unknown>
}

/** Points the stores at a key and loads what's there; with nothing there, a clean start. */
async function load(dKey: string, data: Saved | null, cKey: string, chat: Saved | null) {
  const keep = useStore.getState()
  // Reset first, so nothing from the last person lingers (undo history included).
  useStore.persist.setOptions({ name: dKey })
  useStore.setState({ ...useStore.getInitialState(), ...emptyData(), history: [], welcomed: true, rates: keep.rates, ratesUpdatedAt: keep.ratesUpdatedAt, ratesLive: keep.ratesLive, theme: keep.theme, navCollapsed: keep.navCollapsed, page: keep.page, lastPage: keep.lastPage, toast: null })
  if (data) {
    localStorage.setItem(dKey, JSON.stringify(data))
    await useStore.persist.rehydrate()
  }
  useChat.persist.setOptions({ name: cKey })
  useChat.setState(useChat.getInitialState())
  if (chat) {
    localStorage.setItem(cKey, JSON.stringify(chat))
    await useChat.persist.rehydrate()
  }
}

async function getServerData(): Promise<Saved | null> {
  const res = await fetch(`${API}/data`, { credentials: 'same-origin' })
  if (!res.ok) throw new Error(String(res.status))
  const j = (await res.json()) as { data: Record<string, unknown> | null }
  return j.data ? { state: j.data, version: 0 } : null
}

export async function pushNow() {
  if (auth.kind !== 'server' || !auth.current()) return
  const body = JSON.stringify({ data: savedState() })
  if (body === lastSent) return
  useSync.setState({ status: 'saving' })
  try {
    const res = await fetch(`${API}/data`, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body })
    if (!res.ok) throw new Error(String(res.status))
    const j = (await res.json()) as { updatedAt: string }
    lastSent = body
    useSync.setState({ status: 'saved', at: j.updatedAt })
  } catch {
    useSync.setState({ status: 'offline' })
  }
}

/**
 * Loads this account's data. Order: the server's copy, then this browser's copy, then (with
 * `carryGuest`, or when the account has nothing yet and the guest does) what was added as a
 * guest, which then leaves the guest slot so it isn't on the device twice.
 */
export async function switchToAccount(session: Session, { carryGuest = false }: { carryGuest?: boolean } = {}) {
  switching = true
  try {
    const guest = readSaved(GUEST_DATA)
    let data: Saved | null = null
    let fromServer = false
    if (auth.kind === 'server') {
      try { data = await getServerData(); fromServer = !!data } catch { useSync.setState({ status: 'offline' }) }
    }
    const local = readSaved(dataKey(session.userId))
    if (!data && hasData(local?.state)) data = local
    let carried = false
    if (!data && carryGuest && guest && hasData(guest.state)) { data = guest; carried = true }
    let chat = readSaved(chatKey(session.userId))
    if (carried && !chat) chat = readSaved(GUEST_CHAT)
    await load(dataKey(session.userId), data, chatKey(session.userId), chat)
    if (carried) {
      localStorage.removeItem(GUEST_DATA)
      localStorage.removeItem(GUEST_CHAT)
    }
    lastSent = fromServer ? JSON.stringify({ data: savedState() }) : ''
    if (auth.kind === 'server') {
      useSync.setState({ status: fromServer ? 'saved' : 'off', at: null })
      if (!fromServer && hasData(savedState())) await pushNow()
    }
    return { carried, fromServer }
  } finally {
    switching = false
  }
}

/** Back to the guest slot after logging out (or deleting the account). */
export async function switchToGuest() {
  switching = true
  try {
    if (timer) clearTimeout(timer)
    await load(GUEST_DATA, readSaved(GUEST_DATA), GUEST_CHAT, readSaved(GUEST_CHAT))
    lastSent = ''
    useSync.setState({ status: 'off', at: null })
  } finally {
    switching = false
  }
}

/** Removes this browser's copy of an account's data (after the account is deleted). */
export function forgetAccount(userId: string) {
  localStorage.removeItem(dataKey(userId))
  localStorage.removeItem(chatKey(userId))
}

/** Saves to the server a moment after each change, while signed in to a server account. */
export function startSync() {
  const unsub = useStore.subscribe(() => {
    if (switching || auth.kind !== 'server' || !auth.current()) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void pushNow(), 1200)
  })
  const flush = () => { if (document.visibilityState === 'hidden') void pushNow() }
  document.addEventListener('visibilitychange', flush)
  return () => { unsub(); document.removeEventListener('visibilitychange', flush) }
}

/** Fills the profile from the account where it's missing, so names and email line up. */
function fillProfile(session: Session) {
  const s = useStore.getState()
  const [firstName, ...rest] = session.name.split(' ')
  const p = s.profile
  if (!p || !p.firstName) s.setProfile({ ...(p ?? {}), firstName: firstName ?? '', lastName: rest.join(' '), email: session.email })
  else if (p.email !== session.email) s.setProfile({ ...p, email: session.email })
}

/** After any sign-in: load the account's data, then mark the person signed in. */
export async function afterSignIn(session: Session, opts: { carryGuest?: boolean } = {}) {
  const r = await switchToAccount(session, opts)
  fillProfile(session)
  useAuth.getState().setSession(session)
  return r
}

/** Logs out and goes back to the guest slot. The account's data stays saved for next time. */
export async function signOut() {
  await pushNow()
  await auth.logOut().catch(() => {})
  useAuth.getState().setSession(null)
  await switchToGuest()
}

/** At start-up: find the server, restore the session, load the account's data, start saving. */
export async function bootAccounts() {
  const { session } = await initAuth()
  if (session) {
    await switchToAccount(session)
    fillProfile(session)
  }
  startSync()
  return session
}
