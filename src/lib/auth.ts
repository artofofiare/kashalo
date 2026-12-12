
import { create } from 'zustand'

/**
 * Sign-in for Kashalo.
 *
 * `ServerAuthService` talks to the Kashalo API (served at /api by the dev and preview servers,
 * see server/). Accounts, passwords and codes live on that server; the session is an HttpOnly
 * cookie, so nothing secret is kept in this browser.
 *
 * Where there is no API (the static preview, for instance) `LocalAuthService` keeps a mock
 * account in this browser so the screens still work. It protects nothing. `initAuth()` picks
 * one at start-up.
 */

export type Provider = 'email' | 'google' | 'apple'

export interface Session {
  userId: string
  name: string
  email: string
  verified: boolean
  provider: Provider
  createdAt: string
  /** False for an account made with Google that never set a password. */
  hasPassword?: boolean
  /** This person's invite code (server accounts). */
  refCode?: string
}

export interface AuthService {
  readonly kind: 'server' | 'local'
  /** The signed-in person, or null for a guest. */
  current(): Session | null
  /** Asks the server who is signed in (the cookie may outlive the page). */
  restore(): Promise<Session | null>
  signUp(input: { name: string; email: string; password: string; ref?: string }): Promise<Session>
  logIn(input: { email: string; password: string }): Promise<Session>
  /** Google sign-in with the ID token from Google's button. Server only. */
  google?(credential: string, ref?: string): Promise<{ session: Session; created: boolean }>
  /** Sends a 6-digit code to verify the email. */
  sendVerifyCode(email: string): Promise<void>
  verifyEmail(email: string, code: string): Promise<Session>
  /** Sends a 6-digit code to reset the password. */
  requestReset(email: string): Promise<void>
  resetPassword(input: { email: string; code: string; password: string }): Promise<void>
  logOut(): Promise<void>
  /** Change the password, or set one on a Google account (current is then ignored). */
  changePassword?(input: { current: string; password: string }): Promise<Session>
  /** Sends a code to the new address; the change lands once it's confirmed. Server only. */
  requestEmailChange?(input: { email: string; password: string }): Promise<void>
  confirmEmailChange?(code: string): Promise<Session>
  /** Deletes the account and everything saved with it. Password, or the email for Google accounts. */
  deleteAccount?(input: { password?: string; email?: string }): Promise<void>
  /** How many people joined with this person's invite code. Server only. */
  referrals?(): Promise<{ code: string; joined: number }>
  /** Mock only: the last code "sent", shown on screen because no email goes out. */
  previewCode?(email: string): string | undefined
}

export class AuthError extends Error {}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const passwordProblem = (p: string) => (p.length < 8 ? 'Use at least 8 characters' : !/[A-Za-z]/.test(p) || !/\d/.test(p) ? 'Mix letters and numbers' : null)

/* ---------------- Local mock ---------------- */

interface StoredUser { id: string; name: string; email: string; hash?: string; salt?: string; verified: boolean; provider: Provider; createdAt: string }
interface Stored { users: Record<string, StoredUser>; session: string | null; codes: Record<string, { code: string; purpose: 'verify' | 'reset'; expires: number }> }

const KEY = 'kashalo:auth:v1'
const read = (): Stored => {
  try { return { users: {}, session: null, codes: {}, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return { users: {}, session: null, codes: {} } }
}
const write = (s: Stored) => localStorage.setItem(KEY, JSON.stringify(s))
const norm = (e: string) => e.trim().toLowerCase()
const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('')
const sixDigits = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')

async function hash(password: string, salt: string) {
  const data = new TextEncoder().encode(`${salt}:${password}`)
  const buf = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

const toSession = (u: StoredUser): Session => ({ userId: u.id, name: u.name, email: u.email, verified: u.verified, provider: u.provider, createdAt: u.createdAt, hasPassword: !!u.hash })
const wait = () => new Promise((r) => setTimeout(r, 350))

export class LocalAuthService implements AuthService {
  readonly kind = 'local' as const

  current() {
    const s = read()
    const u = s.session ? Object.values(s.users).find((x) => x.id === s.session) : undefined
    return u ? toSession(u) : null
  }

  private issue(email: string, purpose: 'verify' | 'reset') {
    const s = read()
    s.codes[norm(email)] = { code: sixDigits(), purpose, expires: Date.now() + 10 * 60_000 }
    write(s)
  }

  private check(email: string, code: string, purpose: 'verify' | 'reset') {
    const c = read().codes[norm(email)]
    if (!c || c.purpose !== purpose || c.expires < Date.now()) throw new AuthError('That code has expired. Send a new one.')
    if (c.code !== code.trim()) throw new AuthError('That code doesn’t match. Check it and try again.')
  }

  previewCode(email: string) {
    return read().codes[norm(email)]?.code
  }

  async signUp({ name, email, password }: { name: string; email: string; password: string }) {
    await wait()
    const e = norm(email)
    if (!name.trim()) throw new AuthError('Add your name')
    if (!EMAIL_RE.test(e)) throw new AuthError('Enter a valid email')
    const pw = passwordProblem(password)
    if (pw) throw new AuthError(pw)
    const s = read()
    if (s.users[e]) throw new AuthError('There’s already an account with that email. Log in instead.')
    const salt = rand(16)
    const u: StoredUser = { id: `u_${rand(6)}`, name: name.trim(), email: e, salt, hash: await hash(password, salt), verified: false, provider: 'email', createdAt: new Date().toISOString() }
    s.users[e] = u
    s.session = u.id
    write(s)
    this.issue(e, 'verify')
    return toSession(u)
  }

  async logIn({ email, password }: { email: string; password: string }) {
    await wait()
    const s = read()
    const u = s.users[norm(email)]
    if (!u || !u.salt || (await hash(password, u.salt)) !== u.hash) throw new AuthError('Email or password is wrong')
    s.session = u.id
    write(s)
    return toSession(u)
  }

  async restore() {
    return this.current()
  }

  async changePassword({ current, password }: { current: string; password: string }) {
    await wait()
    const s = read()
    const u = Object.values(s.users).find((x) => x.id === s.session)
    if (!u) throw new AuthError('Log in again first.')
    if (u.salt && (await hash(current, u.salt)) !== u.hash) throw new AuthError('Your current password isn’t right.')
    const pw = passwordProblem(password)
    if (pw) throw new AuthError(pw)
    u.salt = rand(16)
    u.hash = await hash(password, u.salt)
    write(s)
    return toSession(u)
  }

  async deleteAccount({ password }: { password?: string }) {
    await wait()
    const s = read()
    const u = Object.values(s.users).find((x) => x.id === s.session)
    if (!u) throw new AuthError('Log in again first.')
    if (u.salt && (await hash(password ?? '', u.salt)) !== u.hash) throw new AuthError('Your password isn’t right.')
    delete s.users[u.email]
    s.session = null
    write(s)
  }

  async sendVerifyCode(email: string) {
    await wait()
    this.issue(email, 'verify')
  }

  async verifyEmail(email: string, code: string) {
    await wait()
    this.check(email, code, 'verify')
    const s = read()
    const u = s.users[norm(email)]
    if (!u) throw new AuthError('No account with that email')
    u.verified = true
    delete s.codes[norm(email)]
    write(s)
    return toSession(u)
  }

  async requestReset(email: string) {
    await wait()
    if (!EMAIL_RE.test(norm(email))) throw new AuthError('Enter a valid email')
    // Same answer whether or not the account exists, so the form can't be used to find accounts.
    if (read().users[norm(email)]) this.issue(email, 'reset')
  }

  async resetPassword({ email, code, password }: { email: string; code: string; password: string }) {
    await wait()
    this.check(email, code, 'reset')
    const pw = passwordProblem(password)
    if (pw) throw new AuthError(pw)
    const s = read()
    const u = s.users[norm(email)]
    if (!u) throw new AuthError('No account with that email')
    u.salt = rand(16)
    u.hash = await hash(password, u.salt)
    delete s.codes[norm(email)]
    write(s)
  }

  async logOut() {
    const s = read()
    s.session = null
    write(s)
  }
}

/* ---------------- Server ---------------- */

export const API = '/api'

async function call<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API}${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new AuthError('Can’t reach Kashalo. Check the app is still running and try again.')
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new AuthError(json.error || 'Something went wrong. Try again.')
  return json as T
}

export class ServerAuthService implements AuthService {
  readonly kind = 'server' as const
  private me: Session | null = null

  current() { return this.me }
  private keep(u: Session | null) { this.me = u; return u }

  async restore() {
    const r = await call<{ user: Session | null }>('GET', '/auth/me')
    return this.keep(r.user)
  }
  async signUp(input: { name: string; email: string; password: string; ref?: string }) {
    return this.keep((await call<{ user: Session }>('POST', '/auth/signup', input)).user)!
  }
  async logIn(input: { email: string; password: string }) {
    return this.keep((await call<{ user: Session }>('POST', '/auth/login', input)).user)!
  }
  async google(credential: string, ref?: string) {
    const r = await call<{ user: Session; created: boolean }>('POST', '/auth/google', { credential, ref })
    return { session: this.keep(r.user)!, created: r.created }
  }
  async sendVerifyCode() { await call('POST', '/auth/verify/send', {}) }
  async verifyEmail(_email: string, code: string) {
    return this.keep((await call<{ user: Session }>('POST', '/auth/verify', { code })).user)!
  }
  async requestReset(email: string) { await call('POST', '/auth/reset/request', { email }) }
  async resetPassword(input: { email: string; code: string; password: string }) { await call('POST', '/auth/reset', input) }
  async logOut() {
    try { await call('POST', '/auth/logout', {}) } finally { this.keep(null) }
  }
  async changePassword(input: { current: string; password: string }) {
    return this.keep((await call<{ user: Session }>('POST', '/account/password', input)).user)!
  }
  async requestEmailChange(input: { email: string; password: string }) { await call('POST', '/account/email', input) }
  async confirmEmailChange(code: string) {
    return this.keep((await call<{ user: Session }>('POST', '/account/email/confirm', { code })).user)!
  }
  async deleteAccount(input: { password?: string; email?: string }) {
    await call('POST', '/account/delete', input)
    this.keep(null)
  }
  referrals() { return call<{ code: string; joined: number }>('GET', '/account/referrals') }
}

/** What the server can do: whether email really goes out, and whether Google is set up. */
export interface ServerInfo { email: 'resend' | 'console'; google: boolean }

/**
 * The one service the app uses. Starts as the local mock; `initAuth()` swaps in the server one
 * when /api answers. ES modules share this binding, so every `auth.x` call sees the swap.
 */
export let auth: AuthService = new LocalAuthService()

/** Finds the API, restores the session from its cookie, and marks sign-in as ready. */
export async function initAuth(fetchImpl: typeof fetch = fetch) {
  let info: ServerInfo | null = null
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 2500)
    const res = await fetchImpl(`${API}/health`, { signal: ctrl.signal, credentials: 'same-origin' })
    clearTimeout(t)
    const j = res.ok && (res.headers.get('content-type') ?? '').includes('json') ? await res.json() : null
    if (j?.ok) info = { email: j.email === 'resend' ? 'resend' : 'console', google: !!j.google }
  } catch { /* no server: stay local */ }
  let session: Session | null = null
  if (info) {
    auth = new ServerAuthService()
    session = await auth.restore().catch(() => null)
  } else {
    session = auth.current()
  }
  useAuth.setState({ ready: true, serverInfo: info, session })
  return { info, session }
}

export type AuthScreen = 'welcome' | 'signup' | 'login' | 'verify' | 'forgot' | 'reset' | 'onboarding'

/** Who is signed in and which sign-in screen (if any) is open. */
export const useAuth = create<{
  session: Session | null
  screen: AuthScreen | null
  /** Email carried between screens (verify, reset). */
  email: string
  open: (screen: AuthScreen, email?: string) => void
  close: () => void
  setSession: (s: Session | null) => void
  /** True once initAuth has found the server (or not) and restored the session. */
  ready: boolean
  /** Null when there is no server and accounts are the local mock. */
  serverInfo: ServerInfo | null
}>((set) => ({
  ready: false,
  serverInfo: null,
  session: null,
  screen: null,
  email: '',
  open: (screen, email) => set((x) => ({ screen, email: email ?? x.email })),
  close: () => set({ screen: null }),
  setSession: (session) => set({ session }),
}))
