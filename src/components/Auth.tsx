import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Mail, Plus, Sparkles, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { AuthError, EMAIL_RE, auth, passwordProblem, useAuth } from '../lib/auth'
import { GUEST_DATA, afterSignIn, hasData, readSaved } from '../lib/accountData'
import { inviterName, referredBy } from '../lib/invite'
import { CURRENCIES, DISPLAY_CURRENCIES } from '../lib/format'
import { PRESETS, autoAssign, makePlan } from '../lib/plan'
import { BrandIcon, BrandLogo } from './Brand'
import { Field } from './forms'

/* ---------------- Shared bits ---------------- */

function useBusy() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try { await fn() } catch (e) { setError(e instanceof AuthError ? e.message : 'Something went wrong. Try again.') } finally { setBusy(false) }
  }
  return { busy, error, setError, run }
}

export function Password({ value, onChange, autoComplete, autoFocus }: { value: string; onChange: (v: string) => void; autoComplete: string; autoFocus?: boolean }) {
  const [show, setShow] = useState(false)
  return (
    <div className="pw">
      <input className="input" type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} autoFocus={autoFocus} />
      <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
    </div>
  )
}

/** Six boxes for a one-time code; paste fills them all. */
export function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const digits = value.padEnd(6, ' ').slice(0, 6).split('')
  // Fills from box i onward, so fast typing, autofill and multi-digit input all land.
  const latest = useRef(value)
  latest.current = value
  const fill = (i: number, typed: string) => {
    // Read the newest value, not this render's: keys can arrive faster than React redraws.
    const arr = latest.current.padEnd(6, ' ').slice(0, 6).split('')
    if (!typed) arr[i] = ' '
    for (let k = 0; k < typed.length && i + k < 6; k++) arr[i + k] = typed[k]
    const next = arr.join('').replace(/ /g, '')
    latest.current = next
    onChange(next)
    refs.current[Math.min(5, i + typed.length)]?.focus()
  }
  return (
    <div className="code-boxes" onPaste={(e) => { const t = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6); if (t) { e.preventDefault(); onChange(t); refs.current[Math.min(5, t.length)]?.focus() } }}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el }}
          className="code-box num"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          value={d.trim()}
          autoFocus={i === 0}
          aria-label={`Digit ${i + 1}`}
          onFocus={(e) => e.target.select()}
          // onInput rather than onChange: React skips onChange when a digit is retyped over itself.
          onChange={() => {}}
          onInput={(e) => {
            let v = e.currentTarget.value.replace(/\D/g, '')
            if (v.length > 1 && d.trim() && v.startsWith(d.trim())) v = v.slice(1)
            fill(i, v)
          }}
          onKeyDown={(e) => {
            // Typed digits are handled here, so retyping the same digit still moves on.
            if (/^\d$/.test(e.key) && !e.metaKey && !e.ctrlKey) { e.preventDefault(); fill(i, e.key) }
            else if (e.key === 'Backspace' && !d.trim()) refs.current[i - 1]?.focus()
            else if (e.key === 'ArrowLeft') refs.current[i - 1]?.focus()
            else if (e.key === 'ArrowRight') refs.current[i + 1]?.focus()
          }}
        />
      ))}
    </div>
  )
}

/** Where the code is: on screen for the local mock, in the terminal while email isn't set up. */
function CodeNote({ email }: { email: string }) {
  const info = useAuth((a) => a.serverInfo)
  const code = auth.previewCode?.(email)
  if (code) return <div className="mock-note">Preview only: no email is sent here. Your code is <b className="num">{code}</b>.</div>
  if (info?.email === 'console') return <div className="mock-note">Email isn’t set up yet, so the code is printed in the Terminal window that runs Kashalo (and saved in <span className="num">server/.data/outbox.log</span>).</div>
  return null
}

/** "Ada invited you", when this device arrived through someone's invite link. */
function InviteBanner() {
  const [name, setName] = useState<string | null>(null)
  const server = useAuth((a) => !!a.serverInfo)
  useEffect(() => { if (server) void inviterName().then(setName) }, [server])
  if (!name) return null
  return <div className="invite-banner"><Sparkles size={14} /> <span><b>{name}</b> invited you to Kashalo.</span></div>
}

const guestHasData = () => hasData(readSaved(GUEST_DATA)?.state)

/* ---------------- Screens ---------------- */

/** First visit: try it with sample money, start from nothing, or sign in. */
function Welcome() {
  const a = useAuth()
  const s = useStore()
  const pick = (fresh: boolean) => {
    s.setWelcomed()
    if (fresh) s.clearAll()
    a.open('onboarding')
  }
  return (
    <AuthCard title="Welcome to Kashalo" sub="See every account in one place, split each income the way you plan, and keep money moved between accounts balanced.">
      <InviteBanner />
      <div className="welcome-pick">
        <button className="welcome-opt" onClick={() => pick(true)}>
          <span className="welcome-ic"><Plus size={16} /></span>
          <span><b>Start fresh</b><span className="tiny faint">An empty app. Add your own accounts.</span></span>
          <ArrowRight size={15} className="welcome-go" />
        </button>
        <button className="welcome-opt" onClick={() => pick(false)}>
          <span className="welcome-ic"><Sparkles size={16} /></span>
          <span><b>Explore with sample data</b><span className="tiny faint">Made-up accounts and loans. Clear them any time in Settings.</span></span>
          <ArrowRight size={15} className="welcome-go" />
        </button>
      </div>
      <div className="auth-foot">Have an account? <button className="link" onClick={() => { s.setWelcomed(); a.open('login') }}>Log in</button> · <button className="link" onClick={() => { s.setWelcomed(); a.open('signup') }}>Create one</button></div>
    </AuthCard>
  )
}

function SignUp() {
  const a = useAuth()
  const { busy, error, run } = useBusy()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [hasGuest] = useState(guestHasData)
  const [carry, setCarry] = useState(true)
  const pwHint = pw ? passwordProblem(pw) : null
  return (
    <AuthCard title="Save your data" sub="Create an account, so your money isn’t tied to this browser.">
      <InviteBanner />
      <Providers carry={carry} />
      <div className="auth-or"><span>or with email</span></div>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); run(async () => { const sess = await auth.signUp({ name, email, password: pw, ref: referredBy() }); await afterSignIn(sess, { carryGuest: carry }); a.open('verify', sess.email) }) }}>
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus /></Field>
        <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
        <Field label="Password" help={pwHint ?? (pw ? 'Looks good' : 'At least 8 characters, letters and numbers')}><Password value={pw} onChange={setPw} autoComplete="new-password" /></Field>
        {hasGuest && <label className="auth-check"><input type="checkbox" checked={carry} onChange={(e) => setCarry(e.target.checked)} /> Bring what I’ve added as a guest</label>}
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="btn primary lg auth-cta" disabled={busy || !name.trim() || !EMAIL_RE.test(email.trim()) || !!passwordProblem(pw)}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
      <div className="auth-foot">Already have an account? <button className="link" onClick={() => a.open('login')}>Log in</button></div>
    </AuthCard>
  )
}

function LogIn() {
  const a = useAuth()
  const { busy, error, run } = useBusy()
  const [email, setEmail] = useState(a.email)
  const [pw, setPw] = useState('')
  return (
    <AuthCard title="Welcome back" sub="Log in to pick up where you left off.">
      <Providers carry />
      <div className="auth-or"><span>or with email</span></div>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); run(async () => { const sess = await auth.logIn({ email, password: pw }); await afterSignIn(sess, { carryGuest: true }); if (!sess.verified) { await auth.sendVerifyCode(sess.email); a.open('verify', sess.email) } else { a.close(); useStore.getState().notify(`Welcome back, ${sess.name.split(' ')[0]}`) } }) }}>
        <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus /></Field>
        <Field label="Password">
          <Password value={pw} onChange={setPw} autoComplete="current-password" />
        </Field>
        <div className="auth-forgot"><button type="button" className="link tiny" onClick={() => a.open('forgot', email)}>Forgot password?</button></div>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="btn primary lg auth-cta" disabled={busy || !email || !pw}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      <div className="auth-foot">New here? <button className="link" onClick={() => a.open('signup')}>Create an account</button></div>
    </AuthCard>
  )
}

function Verify() {
  const a = useAuth()
  const { busy, error, run } = useBusy()
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(0)
  useEffect(() => { if (code.length === 6) run(async () => { useAuth.getState().setSession(await auth.verifyEmail(a.email, code)); a.open('onboarding') }) }, [code]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <AuthCard icon={<Mail size={20} />} title="Check your email" sub={<>We sent a 6-digit code to <b>{a.email}</b>.</>} back={() => a.open('signup')}>
      <CodeNote email={a.email} key={sent} />
      <CodeInput value={code} onChange={setCode} />
      {error && <div className="auth-error" role="alert">{error}</div>}
      <button className="btn primary lg auth-cta" disabled={busy || code.length < 6} onClick={() => run(async () => { useAuth.getState().setSession(await auth.verifyEmail(a.email, code)); a.open('onboarding') })}>{busy ? 'Checking…' : 'Verify email'}</button>
      <div className="auth-foot">Didn’t get it? <button className="link" onClick={() => run(async () => { await auth.sendVerifyCode(a.email); setCode(''); setSent((n) => n + 1) })}>Send a new code</button></div>
    </AuthCard>
  )
}

function Forgot() {
  const a = useAuth()
  const { busy, error, run } = useBusy()
  const [email, setEmail] = useState(a.email)
  return (
    <AuthCard title="Reset your password" sub="Enter your email and we’ll send you a code." back={() => a.open('login')}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); run(async () => { await auth.requestReset(email); a.open('reset', email.trim().toLowerCase()) }) }}>
        <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus /></Field>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="btn primary lg auth-cta" disabled={busy || !EMAIL_RE.test(email.trim())}>{busy ? 'Sending…' : 'Send code'}</button>
      </form>
    </AuthCard>
  )
}

function Reset() {
  const a = useAuth()
  const { busy, error, run } = useBusy()
  const [code, setCode] = useState('')
  const [pw, setPw] = useState('')
  const [done, setDone] = useState(false)
  if (done) {
    return (
      <AuthCard icon={<Check size={20} />} title="Password changed" sub="You can log in with your new password now.">
        <button className="btn primary lg auth-cta" onClick={() => a.open('login')}>Log in</button>
      </AuthCard>
    )
  }
  return (
    <AuthCard title="Choose a new password" sub={<>If <b>{a.email}</b> has an account, a code is on its way.</>} back={() => a.open('forgot')}>
      <CodeNote email={a.email} />
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); run(async () => { await auth.resetPassword({ email: a.email, code, password: pw }); setDone(true) }) }}>
        <Field label="Code"><CodeInput value={code} onChange={setCode} /></Field>
        <Field label="New password" help={pw ? passwordProblem(pw) ?? 'Looks good' : 'At least 8 characters, letters and numbers'}><Password value={pw} onChange={setPw} autoComplete="new-password" /></Field>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="btn primary lg auth-cta" disabled={busy || code.length < 6 || !!passwordProblem(pw)}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </AuthCard>
  )
}

const USES = ['Personal budgeting', 'Household', 'Freelancing', 'Small business', 'Side hustle', 'Investing', 'Paying off debt']

function Onboarding() {
  const s = useStore()
  const a = useAuth()
  const [step, setStep] = useState(0)
  const [uses, setUses] = useState<string[]>(s.uses)
  const [cur, setCur] = useState(s.currency)
  const finish = (then?: () => void) => {
    s.setUses(uses)
    // Plans were offered here, so don't offer them again on the next visit.
    useStore.setState({ planPrompted: true })
    if (cur !== s.currency) { s.setCurrency(cur); s.setDisplayCurrency(cur) }
    a.close()
    s.notify(`You’re all set${a.session ? `, ${a.session.name.split(' ')[0]}` : ''}`)
    then?.()
  }
  const steps = ['What for', 'Currency', 'Plan']
  return (
    <AuthCard
      title={step === 0 ? 'What will you use Kashalo for?' : step === 1 ? 'Your main currency' : 'Choose a plan'}
      sub={step === 0 ? 'Pick all that fit. Kash tailors suggestions to it.' : step === 1 ? 'Amounts are recorded in this. You can show them in another one any time.' : 'Every time money comes in, it’s split by these percentages.'}
      back={step > 0 ? () => setStep(step - 1) : undefined}
      top={<div className="steps" aria-label={`Step ${step + 1} of 3`}>{steps.map((t, i) => <span key={t} className={i <= step ? 'on' : ''}><i />{t}</span>)}</div>}
    >
      {step === 0 && (
        <>
          <div className="chip-pick">
            {USES.map((u) => {
              const on = uses.includes(u)
              return <button key={u} type="button" aria-pressed={on} className={on ? 'on' : ''} onClick={() => setUses(on ? uses.filter((x) => x !== u) : [...uses, u])}>{on && <Check size={13} />}{u}</button>
            })}
          </div>
          <button className="btn primary lg auth-cta" onClick={() => setStep(1)}>Continue <ArrowRight size={15} /></button>
        </>
      )}
      {step === 1 && (
        <>
          <div className="cur-pick">
            {[...DISPLAY_CURRENCIES.map((c) => c.code), ...Object.keys(CURRENCIES).filter((k) => !DISPLAY_CURRENCIES.some((c) => c.code === k))].map((k) => (
              <button key={k} type="button" aria-pressed={cur === k} className={cur === k ? 'on' : ''} onClick={() => setCur(k)}>
                {DISPLAY_CURRENCIES.find((c) => c.code === k) ? <span className="flag">{DISPLAY_CURRENCIES.find((c) => c.code === k)!.flag}</span> : <span className="flag sym">{CURRENCIES[k].symbol}</span>}
                <span><b>{k}</b><span className="tiny faint">{CURRENCIES[k].label}</span></span>
              </button>
            ))}
          </div>
          <button className="btn primary lg auth-cta" onClick={() => setStep(2)}>Continue <ArrowRight size={15} /></button>
        </>
      )}
      {step === 2 && (
        <div className="stack" style={{ gap: 10 }}>
          {PRESETS.map((p) => (
            <button key={p.id} className="plan-pick" onClick={() => finish(() => { const st = useStore.getState(); st.setPlan(makePlan(p.name.split(' · ')[0], autoAssign(p.buckets.map((b) => ({ ...b, accountIds: [] })), st.accounts))) })}>
              <span className="plan-pick-bar" aria-hidden>{p.buckets.map((b, i) => <i key={b.name} style={{ flex: b.percent, background: `var(--series-${i + 1})` }} />)}</span>
              <b>{p.name}</b>
              <span className="tiny faint">{p.buckets.map((b) => `${b.name} ${b.percent}%`).join(' · ')}</span>
            </button>
          ))}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" onClick={() => finish(() => useStore.getState().setPlanSetup('build'))}><Plus size={14} /> Build my own</button>
            <button className="btn" onClick={() => finish(() => useStore.getState().setPlanSetup('kash'))}><BrandIcon size={15} /> Ask Kash</button>
            <span className="spacer" />
            <button className="btn ghost" onClick={() => finish()}>{s.plan ? 'Keep my plan' : 'Later'}</button>
          </div>
        </div>
      )}
    </AuthCard>
  )
}

type GoogleId = {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; auto_select?: boolean }) => void
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void
}
const googleId = () => (window as unknown as { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id
let gisLoading: Promise<void> | null = null
function loadGoogle() {
  return (gisLoading ??= new Promise<void>((resolve, reject) => {
    if (googleId()) return resolve()
    const el = document.createElement('script')
    el.src = 'https://accounts.google.com/gsi/client'
    el.async = true
    el.onload = () => resolve()
    el.onerror = () => { gisLoading = null; reject(new Error('Google sign-in didn’t load')) }
    document.head.appendChild(el)
  }))
}

/** Google's own button (it opens Google's sign-in), then the server checks the token. */
function GoogleButton({ carry }: { carry: boolean }) {
  const a = useAuth()
  const ref = useRef<HTMLDivElement>(null)
  const { error, setError, run } = useBusy()
  const carryRef = useRef(carry)
  carryRef.current = carry
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
  useEffect(() => {
    if (!clientId) return
    let gone = false
    loadGoogle().then(() => {
      const g = googleId()
      if (gone || !g || !ref.current) return
      g.initialize({
        client_id: clientId,
        callback: (r) => run(async () => {
          const { session, created } = await auth.google!(r.credential, referredBy())
          await afterSignIn(session, { carryGuest: carryRef.current })
          if (created) a.open('onboarding')
          else { a.close(); useStore.getState().notify(`Welcome back, ${session.name.split(' ')[0]}`) }
        }),
      })
      g.renderButton(ref.current, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', width: ref.current.offsetWidth || 320 })
    }).catch(() => setError('Google sign-in didn’t load. Check your connection.'))
    return () => { gone = true }
  }, [clientId]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <div ref={ref} className="gis-slot" />
      {error && <div className="auth-error" role="alert">{error}</div>}
    </>
  )
}

/** Google when the server has it set up; Apple waits for the live domain. Hidden for the local mock. */
function Providers({ carry }: { carry: boolean }) {
  const info = useAuth((a) => a.serverInfo)
  if (!info) return null
  const google = info.google && !!import.meta.env.VITE_GOOGLE_CLIENT_ID
  return (
    <div className="auth-providers">
      {google ? <GoogleButton carry={carry} /> : <button className="btn lg" disabled title="Add a Google client ID to .env to turn this on"><span className="prov g" aria-hidden>G</span> Continue with Google</button>}
      <button className="btn lg" disabled title="Needs the live app.kashalo.com address"><span className="prov a" aria-hidden></span> Continue with Apple</button>
      <div className="tiny faint auth-prov-note">{google ? 'Apple sign-in arrives with app.kashalo.com.' : 'Google and Apple sign-in arrive once they’re set up for Kashalo.'}</div>
    </div>
  )
}

/* ---------------- Layout ---------------- */

function AuthCard({ title, sub, icon, back, top, children }: { title: string; sub?: ReactNode; icon?: ReactNode; back?: () => void; top?: ReactNode; children: ReactNode }) {
  return (
    <div className="auth-card" key={title}>
      {back && <button className="btn ghost sm auth-back" onClick={back}><ArrowLeft size={14} /> Back</button>}
      {top}
      {icon && <div className="auth-icon">{icon}</div>}
      <h1>{title}</h1>
      {sub && <p className="auth-sub">{sub}</p>}
      {children}
    </div>
  )
}

/** A calm, made-up preview of the app for the right side. */
function Preview() {
  const rows = [
    { name: 'Growth', pct: 50, color: 'var(--series-1)', amt: '$1,000' },
    { name: 'Essentials', pct: 20, color: 'var(--series-2)', amt: '$400' },
    { name: 'Stability', pct: 15, color: 'var(--series-3)', amt: '$300' },
    { name: 'Rewards', pct: 15, color: 'var(--series-4)', amt: '$300' },
  ]
  return (
    <div className="auth-preview" aria-hidden>
      <div className="ap-card">
        <div className="ap-k">$2,000 came in</div>
        <div className="ap-bar">{rows.map((r) => <i key={r.name} style={{ flex: r.pct, background: r.color }} />)}</div>
        {rows.map((r, i) => (
          <div key={r.name} className="ap-row" style={{ animationDelay: `${200 + i * 90}ms` }}>
            <i className="dot" style={{ background: r.color }} /><span>{r.name}</span><span className="faint">{r.pct}%</span><span className="spacer" /><span className="num">{r.amt}</span>
          </div>
        ))}
      </div>
      <div className="ap-quote">Every income, split the way you planned. Kash tells you what to send where.</div>
    </div>
  )
}

/** Sign-in, sign-up and onboarding, over the app. Closing goes back to it as a guest. */
export function AuthScreens() {
  const screen = useAuth((s) => s.screen)
  const close = useAuth((s) => s.close)
  const server = useAuth((s) => !!s.serverInfo)
  useEffect(() => {
    if (!screen) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && screen !== 'onboarding' && screen !== 'welcome') close() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [screen, close])
  if (!screen) return null
  return (
    <div className="auth" role="dialog" aria-modal="true" aria-label="Your account">
      <div className="auth-left">
        <div className="auth-top">
          <span className="auth-brand"><BrandLogo height={24} /></span>
          <span className="spacer" />
          {screen !== 'onboarding' && screen !== 'welcome' && <button className="btn ghost sm" onClick={close}><X size={14} /> Keep using as guest</button>}
        </div>
        <div className="auth-body">
          {screen === 'welcome' && <Welcome />}
          {screen === 'signup' && <SignUp />}
          {screen === 'login' && <LogIn />}
          {screen === 'verify' && <Verify />}
          {screen === 'forgot' && <Forgot />}
          {screen === 'reset' && <Reset />}
          {screen === 'onboarding' && <Onboarding />}
        </div>
        <div className="auth-legal tiny faint">{server ? 'Your account and data are kept by the Kashalo server running on this computer.' : 'Preview: accounts here are kept in this browser only.'}</div>
      </div>
      <Preview />
    </div>
  )
}
