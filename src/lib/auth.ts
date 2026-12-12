import { create } from 'zustand'

/**
 * Sign-in for Kashalo.
 *
 * IMPORTANT: there is no server yet. `LocalAuthService` below is a stand-in that keeps a mock
 * session in this browser so the screens and flow can be built and tried. It does not protect
 * anything: real accounts, email codes and password checks need a backend. Swap in a real
 * service that implements `AuthService` (same methods) and the screens keep working.
 *
 * The mock never stores a password: only a salted SHA-256 hash, and only in this browser.
 */

export type Provider = 'email' | 'google' | 'apple'

export interface Session {
  userId: string
  name: string
  email: string
  verified: boolean
  provider: Provider
  createdAt: string
}

export interface AuthService {
  /** The signed-in person, or null for a guest. */
  current(): Session | null
  signUp(input: { name: string; email: string; password: string }): Promise<Session>
  logIn(input: { email: string; password: string }): Promise<Session>
  /** Google / Apple. Placeholders in the mock. */
  continueWith(provider: Exclude<Provider, 'email'>): Promise<Session>
  /** Sends a 6-digit code to verify the email. */
  sendVerifyCode(email: string): Promise<void>
  verifyEmail(email: string, code: string): Promise<Session>
  /** Sends a 6-digit code to reset the password. */
  requestReset(email: string): Promise<void>
  resetPassword(input: { email: string; code: string; password: string }): Promise<void>
  logOut(): Promise<void>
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

const toSession = (u: StoredUser): Session => ({ userId: u.id, name: u.name, email: u.email, verified: u.verified, provider: u.provider, createdAt: u.createdAt })
const wait = () => new Promise((r) => setTimeout(r, 350))

export class LocalAuthService implements AuthService {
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

  async continueWith(provider: Exclude<Provider, 'email'>) {
    await wait()
    // Placeholder: a real service opens the provider's sign-in. Here it makes a local account.
    const s = read()
    const e = `you@${provider}.example`
    const u = s.users[e] ?? { id: `u_${rand(6)}`, name: provider === 'google' ? 'Google user' : 'Apple user', email: e, verified: true, provider, createdAt: new Date().toISOString() }
    s.users[e] = u
    s.session = u.id
    write(s)
    return toSession(u)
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

/** The one service the app uses. Replace with a server-backed one later. */
export const auth: AuthService = new LocalAuthService()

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
}>((set) => ({
  session: typeof localStorage !== 'undefined' ? auth.current() : null,
  screen: null,
  email: '',
  open: (screen, email) => set((x) => ({ screen, email: email ?? x.email })),
  close: () => set({ screen: null }),
  setSession: (session) => set({ session }),
}))
