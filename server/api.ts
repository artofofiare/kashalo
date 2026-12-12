/**
 * Kashalo's API: accounts, sign-in sessions, email codes, Google sign-in, invites and each
 * account's saved data. Runs inside the Vite dev server (see vite.config.ts), so `npm run dev`
 * starts it too. Storage is one JSON file under server/.data (git-ignored).
 *
 * Security basics: passwords are hashed with scrypt; sessions are random tokens kept only as a
 * SHA-256 hash, sent as an HttpOnly SameSite=Lax cookie; codes are hashed, expire in 10 minutes
 * and allow 5 tries; POSTs must be JSON (no cross-site form posts); auth routes are rate limited.
 */
import { createHash, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { Store, type User } from './db.ts'
import { sendMail, type MailConfig } from './mail.ts'

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>

export interface ApiConfig {
  dataFile: string
  mail: MailConfig
  /** Google OAuth client id. Empty: Google sign-in is off. */
  googleClientId: string
  appUrl: string
  /** Tests swap these. */
  now?: () => number
  verifyGoogle?: (credential: string, clientId: string) => Promise<GoogleProfile>
}
export interface GoogleProfile { sub: string; email: string; emailVerified: boolean; name: string; picture?: string }

export interface ApiRequest { method: string; path: string; headers: Record<string, string | undefined>; body: unknown; ip: string }
export interface ApiResponse { status: number; headers?: Record<string, string | string[]>; body?: unknown }

const SESSION_DAYS = 30
const CODE_MIN = 10
const COOKIE = 'kashalo_sid'
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const passwordProblem = (p: string) => (p.length < 8 ? 'Use at least 8 characters' : !/[A-Za-z]/.test(p) || !/\d/.test(p) ? 'Mix letters and numbers' : null)
const norm = (e: string) => String(e ?? '').trim().toLowerCase()
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newRef = () => Array.from({ length: 6 }, () => REF_ALPHABET[randomInt(REF_ALPHABET.length)]).join('')

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
const bad = (m: string) => new HttpError(400, m)

async function hashPassword(pw: string) {
  const salt = randomBytes(16)
  const hash = await scrypt(pw, salt, 64)
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`
}
async function checkPassword(pw: string, stored?: string) {
  if (!stored) return false
  const [, s, h] = stored.split('$')
  const hash = await scrypt(pw, Buffer.from(s, 'base64'), 64)
  const want = Buffer.from(h, 'base64')
  return want.length === hash.length && timingSafeEqual(want, hash)
}

/** Google's own endpoint checks the signature and expiry; we check it was issued for our app. */
async function verifyGoogleDefault(credential: string, clientId: string): Promise<GoogleProfile> {
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`)
  if (!r.ok) throw new HttpError(401, 'Google sign-in didn’t go through. Try again.')
  const t = (await r.json()) as Record<string, string>
  if (t.aud !== clientId || !['accounts.google.com', 'https://accounts.google.com'].includes(t.iss)) throw new HttpError(401, 'That Google sign-in wasn’t for Kashalo.')
  return { sub: t.sub, email: norm(t.email), emailVerified: t.email_verified === 'true', name: t.name || t.given_name || t.email.split('@')[0], picture: t.picture }
}

/** Public shape of a user. Never includes the password hash. */
const publicUser = (u: User) => ({
  userId: u.id,
  name: u.name,
  email: u.email,
  verified: u.verified,
  provider: u.google && !u.pass ? ('google' as const) : ('email' as const),
  hasPassword: !!u.pass,
  createdAt: u.createdAt,
  refCode: u.refCode,
})

export function createApi(cfg: ApiConfig) {
  const db = new Store(cfg.dataFile)
  const now = cfg.now ?? Date.now
  const hits = new Map<string, number[]>()

  /** At most `n` calls a minute per IP for a route group. */
  const limit = (key: string, n: number) => {
    const t = now()
    const list = (hits.get(key) ?? []).filter((x) => t - x < 60_000)
    if (list.length >= n) throw new HttpError(429, 'Too many tries. Wait a minute and try again.')
    list.push(t)
    hits.set(key, list)
  }

  const cookie = (token: string, maxAge: number) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${cfg.appUrl.startsWith('https:') ? '; Secure' : ''}`

  function startSession(userId: string): Record<string, string> {
    const token = randomBytes(32).toString('base64url')
    db.data.sessions[sha(token)] = { userId, expires: now() + SESSION_DAYS * 86400_000 }
    db.save()
    return { 'set-cookie': cookie(token, SESSION_DAYS * 86400) }
  }

  function sessionUser(req: ApiRequest): { user: User; key: string } | null {
    const raw = (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)
    if (!raw) return null
    const key = sha(raw)
    const s = db.data.sessions[key]
    if (!s || s.expires < now()) return null
    const user = db.data.users[s.userId]
    return user ? { user, key } : null
  }
  const need = (req: ApiRequest) => {
    const s = sessionUser(req)
    if (!s) throw new HttpError(401, 'Log in again to continue.')
    return s
  }

  async function issueCode(email: string, purpose: 'verify' | 'reset' | 'email', userId?: string, newEmail?: string) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
    db.data.codes[`${purpose}:${userId ?? email}`] = { hash: sha(code), expires: now() + CODE_MIN * 60_000, tries: 0, newEmail }
    db.save()
    const what = purpose === 'verify' ? 'verify your email' : purpose === 'reset' ? 'reset your password' : 'confirm your new email'
    try {
      await sendMail(cfg.mail, {
        to: newEmail ?? email,
        subject: `${code} is your Kashalo code`,
        text: `Your code to ${what} is ${code}.\n\nIt works for ${CODE_MIN} minutes. If you didn’t ask for it, you can ignore this email.\n\nKashalo`,
        code,
      })
    } catch {
      throw new HttpError(502, 'Couldn’t send the email. Try again in a moment.')
    }
  }

  function useCode(key: string, code: string) {
    const c = db.data.codes[key]
    if (!c || c.expires < now()) throw bad('That code has expired. Send a new one.')
    if (c.tries >= 5) { delete db.data.codes[key]; db.save(); throw bad('Too many wrong codes. Send a new one.') }
    if (sha(String(code ?? '').trim()) !== c.hash) { c.tries++; db.save(); throw bad('That code doesn’t match. Check it and try again.') }
    delete db.data.codes[key]
    db.save()
    return c
  }

  function makeUser(p: { name: string; email: string; pass?: string; verified: boolean; google?: string; ref?: string }): User {
    let refCode = newRef()
    while (Object.values(db.data.users).some((u) => u.refCode === refCode)) refCode = newRef()
    const inviter = p.ref ? Object.values(db.data.users).find((u) => u.refCode === String(p.ref).toUpperCase()) : undefined
    const u: User = { id: `u_${randomBytes(8).toString('hex')}`, name: p.name.trim().slice(0, 80), email: p.email, pass: p.pass, verified: p.verified, google: p.google, createdAt: new Date(now()).toISOString(), refCode, referredBy: inviter?.id }
    db.data.users[u.id] = u
    db.save()
    return u
  }
  const byEmail = (email: string) => Object.values(db.data.users).find((u) => u.email === norm(email))

  function dropSessionsOf(userId: string, keep?: string) {
    for (const [k, s] of Object.entries(db.data.sessions)) if (s.userId === userId && k !== keep) delete db.data.sessions[k]
  }

  type Body = Record<string, string | undefined>
  const routes: Record<string, (req: ApiRequest, b: Body) => Promise<ApiResponse> | ApiResponse> = {
    'GET /health': () => ({ status: 200, body: { ok: true, email: cfg.mail.resendKey ? 'resend' : 'console', google: !!cfg.googleClientId } }),

    'POST /auth/signup': async (req, b) => {
      limit(`signup:${req.ip}`, 10)
      const email = norm(b.email ?? '')
      if (!String(b.name ?? '').trim()) throw bad('Add your name')
      if (!EMAIL_RE.test(email)) throw bad('Enter a valid email')
      const pw = passwordProblem(b.password ?? '')
      if (pw) throw bad(pw)
      if (byEmail(email)) throw new HttpError(409, 'There’s already an account with that email. Log in instead.')
      const u = makeUser({ name: b.name!, email, pass: await hashPassword(b.password!), verified: false, ref: b.ref })
      await issueCode(email, 'verify', u.id)
      return { status: 201, headers: startSession(u.id), body: { user: publicUser(u), created: true } }
    },

    'POST /auth/login': async (req, b) => {
      limit(`login:${req.ip}`, 10)
      const u = byEmail(b.email ?? '')
      if (!u || !(await checkPassword(b.password ?? '', u.pass))) throw new HttpError(401, u && !u.pass ? 'This account uses Google. Continue with Google, or reset the password to set one.' : 'Email or password is wrong')
      return { status: 200, headers: startSession(u.id), body: { user: publicUser(u) } }
    },

    'POST /auth/google': async (req, b) => {
      limit(`google:${req.ip}`, 20)
      if (!cfg.googleClientId) throw bad('Google sign-in isn’t set up on this server.')
      const g = await (cfg.verifyGoogle ?? verifyGoogleDefault)(b.credential ?? '', cfg.googleClientId)
      if (!g.emailVerified) throw bad('Verify that email with Google first.')
      let u = Object.values(db.data.users).find((x) => x.google === g.sub) ?? byEmail(g.email)
      let created = false
      if (u) {
        u.google = g.sub
        u.verified = true
        db.save()
      } else {
        u = makeUser({ name: g.name, email: g.email, verified: true, google: g.sub, ref: b.ref })
        created = true
      }
      return { status: 200, headers: startSession(u.id), body: { user: publicUser(u), created } }
    },

    'POST /auth/logout': (req) => {
      const s = sessionUser(req)
      if (s) { delete db.data.sessions[s.key]; db.save() }
      return { status: 200, headers: { 'set-cookie': cookie('', 0) }, body: { ok: true } }
    },

    'GET /auth/me': (req) => {
      const s = sessionUser(req)
      return s ? { status: 200, body: { user: publicUser(s.user) } } : { status: 200, body: { user: null } }
    },

    'POST /auth/verify/send': async (req) => {
      const { user } = need(req)
      limit(`code:${user.id}`, 3)
      if (!user.verified) await issueCode(user.email, 'verify', user.id)
      return { status: 200, body: { ok: true } }
    },

    'POST /auth/verify': (req, b) => {
      const { user } = need(req)
      limit(`verify:${req.ip}`, 20)
      useCode(`verify:${user.id}`, b.code ?? '')
      user.verified = true
      db.save()
      return { status: 200, body: { user: publicUser(user) } }
    },

    'POST /auth/reset/request': async (req, b) => {
      limit(`reset:${req.ip}`, 5)
      const email = norm(b.email ?? '')
      if (!EMAIL_RE.test(email)) throw bad('Enter a valid email')
      // Same answer whether or not the account exists, so the form can't be used to find accounts.
      if (byEmail(email)) await issueCode(email, 'reset')
      return { status: 200, body: { ok: true } }
    },

    'POST /auth/reset': async (req, b) => {
      limit(`reset2:${req.ip}`, 20)
      const email = norm(b.email ?? '')
      useCode(`reset:${email}`, b.code ?? '')
      const pw = passwordProblem(b.password ?? '')
      if (pw) throw bad(pw)
      const u = byEmail(email)
      if (!u) throw bad('That code has expired. Send a new one.')
      u.pass = await hashPassword(b.password!)
      u.verified = true
      dropSessionsOf(u.id)
      db.save()
      return { status: 200, body: { ok: true } }
    },

    'POST /account/password': async (req, b) => {
      const { user, key } = need(req)
      limit(`pw:${user.id}`, 10)
      if (user.pass && !(await checkPassword(b.current ?? '', user.pass))) throw bad('Your current password isn’t right.')
      const pw = passwordProblem(b.password ?? '')
      if (pw) throw bad(pw)
      user.pass = await hashPassword(b.password!)
      dropSessionsOf(user.id, key)
      db.save()
      return { status: 200, body: { user: publicUser(user) } }
    },

    'POST /account/email': async (req, b) => {
      const { user } = need(req)
      limit(`email:${user.id}`, 5)
      const email = norm(b.email ?? '')
      if (!EMAIL_RE.test(email)) throw bad('Enter a valid email')
      if (email === user.email) throw bad('That’s already your email.')
      if (byEmail(email)) throw bad('Another account already uses that email.')
      if (user.pass && !(await checkPassword(b.password ?? '', user.pass))) throw bad('Your password isn’t right.')
      await issueCode(user.email, 'email', user.id, email)
      return { status: 200, body: { ok: true } }
    },

    'POST /account/email/confirm': (req, b) => {
      const { user } = need(req)
      const c = useCode(`email:${user.id}`, b.code ?? '')
      if (!c.newEmail || byEmail(c.newEmail)) throw bad('Another account already uses that email.')
      user.email = c.newEmail
      user.verified = true
      db.save()
      return { status: 200, body: { user: publicUser(user) } }
    },

    'POST /account/delete': async (req, b) => {
      const { user } = need(req)
      limit(`del:${user.id}`, 5)
      if (user.pass ? !(await checkPassword(b.password ?? '', user.pass)) : norm(b.email ?? '') !== user.email) throw bad(user.pass ? 'Your password isn’t right.' : 'Type your email to confirm.')
      dropSessionsOf(user.id)
      delete db.data.users[user.id]
      delete db.data.blobs[user.id]
      for (const k of Object.keys(db.data.codes)) if (k.endsWith(`:${user.id}`) || k === `reset:${user.email}`) delete db.data.codes[k]
      db.save()
      return { status: 200, headers: { 'set-cookie': cookie('', 0) }, body: { ok: true } }
    },

    'GET /account/referrals': (req) => {
      const { user } = need(req)
      const joined = Object.values(db.data.users).filter((u) => u.referredBy === user.id).length
      return { status: 200, body: { code: user.refCode, joined } }
    },

    'GET /data': (req) => {
      const { user } = need(req)
      const blob = db.data.blobs[user.id]
      return { status: 200, body: blob ? { data: blob.data, updatedAt: blob.updatedAt } : { data: null, updatedAt: null } }
    },

    'PUT /data': (req, b) => {
      const { user } = need(req)
      const body = b as unknown as { data?: unknown }
      if (!body?.data || typeof body.data !== 'object') throw bad('Nothing to save.')
      const updatedAt = new Date(now()).toISOString()
      db.data.blobs[user.id] = { data: body.data, updatedAt }
      db.save()
      return { status: 200, body: { updatedAt } }
    },
  }

  async function handle(req: ApiRequest): Promise<ApiResponse> {
    try {
      if (req.path.startsWith('/invite/') && req.method === 'GET') {
        limit(`invite:${req.ip}`, 30)
        const code = req.path.slice(8).toUpperCase()
        const u = Object.values(db.data.users).find((x) => x.refCode === code)
        return { status: 200, body: u ? { firstName: u.name.split(' ')[0] } : { firstName: null } }
      }
      const route = routes[`${req.method} ${req.path}`]
      if (!route) return { status: 404, body: { error: 'Not found' } }
      if (req.method !== 'GET' && !String(req.headers['content-type'] ?? '').includes('application/json')) return { status: 415, body: { error: 'Send JSON.' } }
      return await route(req, (req.body ?? {}) as Body)
    } catch (e) {
      if (e instanceof HttpError) return { status: e.status, body: { error: e.message } }
      console.error('[kashalo api]', e)
      return { status: 500, body: { error: 'Something went wrong on the server. Try again.' } }
    }
  }

  return { handle, db }
}
