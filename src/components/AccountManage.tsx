import { useState } from 'react'
import { AtSign, KeyRound, Trash2 } from 'lucide-react'
import { AuthError, EMAIL_RE, auth, passwordProblem, useAuth } from '../lib/auth'
import { forgetAccount, signOut } from '../lib/accountData'
import { useStore } from '../lib/store'
import { CodeInput, Password } from './Auth'
import { Field, FormFooter } from './forms'
import { Modal } from './ui'

function useRun() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try { await fn() } catch (e) { setError(e instanceof AuthError ? e.message : 'Something went wrong. Try again.') } finally { setBusy(false) }
  }
  return { busy, error, run }
}

function EmailSheet({ onDone }: { onDone: () => void }) {
  const a = useAuth()
  const info = a.serverInfo
  const session = a.session!
  const { busy, error, run } = useRun()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  if (sent) {
    return (
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(async () => { const s = await auth.confirmEmailChange!(code); a.setSession(s); const st = useStore.getState(); if (st.profile) st.setProfile({ ...st.profile, email: s.email }); st.notify(`Your email is now ${s.email}`); onDone() }) }}>
        <div className="callout small"><AtSign size={14} /> <span>We sent a 6-digit code to <b>{email}</b>. Your email changes once you enter it.{info?.email === 'console' && ' Email isn’t set up yet, so the code is printed in the Terminal window that runs Kashalo.'}</span></div>
        <Field label="Code"><CodeInput value={code} onChange={setCode} /></Field>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <FormFooter secondary={<button type="button" className="btn" onClick={() => setSent(false)}>Back</button>} primary={<button className="btn primary" disabled={busy || code.length < 6}>{busy ? 'Checking…' : 'Change email'}</button>} />
      </form>
    )
  }
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(async () => { await auth.requestEmailChange!({ email, password: pw }); setSent(true) }) }}>
      <Field label="New email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus /></Field>
      {session.hasPassword !== false && <Field label="Your password" help="So no one else can change it."><Password value={pw} onChange={setPw} autoComplete="current-password" /></Field>}
      {error && <div className="auth-error" role="alert">{error}</div>}
      <FormFooter secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>} primary={<button className="btn primary" disabled={busy || !EMAIL_RE.test(email.trim()) || (session.hasPassword !== false && !pw)}>{busy ? 'Sending…' : 'Send code'}</button>} />
    </form>
  )
}

function PasswordSheet({ onDone }: { onDone: () => void }) {
  const a = useAuth()
  const has = a.session?.hasPassword !== false
  const { busy, error, run } = useRun()
  const [cur, setCur] = useState('')
  const [pw, setPw] = useState('')
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(async () => { a.setSession(await auth.changePassword!({ current: cur, password: pw })); useStore.getState().notify(has ? 'Password changed. Other devices are logged out.' : 'Password set. You can log in with email too.'); onDone() }) }}>
      {has && <Field label="Current password"><Password value={cur} onChange={setCur} autoComplete="current-password" autoFocus /></Field>}
      <Field label="New password" help={pw ? passwordProblem(pw) ?? 'Looks good' : 'At least 8 characters, letters and numbers'}><Password value={pw} onChange={setPw} autoComplete="new-password" autoFocus={!has} /></Field>
      {error && <div className="auth-error" role="alert">{error}</div>}
      <FormFooter secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>} primary={<button className="btn primary" disabled={busy || (has && !cur) || !!passwordProblem(pw)}>{busy ? 'Saving…' : has ? 'Change password' : 'Set password'}</button>} />
    </form>
  )
}

function DeleteSheet({ onDone }: { onDone: () => void }) {
  const a = useAuth()
  const session = a.session!
  const has = session.hasPassword !== false
  const { busy, error, run } = useRun()
  const [value, setValue] = useState('')
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(async () => {
      await auth.deleteAccount!(has ? { password: value } : { email: value })
      forgetAccount(session.userId)
      await signOut()
      useStore.getState().notify('Your account and its data are deleted.')
      onDone()
    }) }}>
      <div className="callout small danger-callout"><Trash2 size={14} /> <span>This deletes your account and everything saved with it{a.serverInfo ? ', on the server and in this browser' : ''}. It can’t be undone. Make a backup first if you might want it later.</span></div>
      {has
        ? <Field label="Your password"><Password value={value} onChange={setValue} autoComplete="current-password" autoFocus /></Field>
        : <Field label={<>Type <b>{session.email}</b> to confirm</>}><input className="input" value={value} onChange={(e) => setValue(e.target.value)} autoFocus /></Field>}
      {error && <div className="auth-error" role="alert">{error}</div>}
      <FormFooter secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>} primary={<button className="btn danger" disabled={busy || !value}>{busy ? 'Deleting…' : 'Delete my account'}</button>} />
    </form>
  )
}

/** Email, password and delete rows for Settings › Account, each opening its own side sheet. */
export function useAccountSheets() {
  const [open, setOpen] = useState<'email' | 'password' | 'delete' | null>(null)
  const done = () => setOpen(null)
  const sheets = (
    <>
      {open === 'email' && <Modal title="Change email" sub="We’ll send a code to the new address." onClose={done}><EmailSheet onDone={done} /></Modal>}
      {open === 'password' && <Modal title={useAuth.getState().session?.hasPassword === false ? 'Set a password' : 'Change password'} onClose={done}><PasswordSheet onDone={done} /></Modal>}
      {open === 'delete' && <Modal title="Delete account" onClose={done}><DeleteSheet onDone={done} /></Modal>}
    </>
  )
  return { open: setOpen, sheets, icons: { email: <AtSign size={16} />, password: <KeyRound size={16} />, delete: <Trash2 size={16} /> } }
}
