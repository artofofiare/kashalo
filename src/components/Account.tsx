import { useState } from 'react'
import { Check, ChevronsUpDown, CloudUpload, Gift, LogIn, LogOut, Moon, Settings, Sun, UserRound, UserPen, X } from 'lucide-react'
import { auth, useAuth } from '../lib/auth'
import { DISPLAY_CURRENCIES, rateBetween } from '../lib/format'
import { useStore, type Profile } from '../lib/store'
import { Field, Modal } from './ui'
import { FormFooter } from './forms'
import { usePopover } from './usePopover'
import { InviteSheet } from './Invite'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function initials(p: Profile) {
  return ((p.firstName[0] ?? '') + (p.lastName[0] ?? '')).toUpperCase() || p.email[0]?.toUpperCase() || '?'
}

/** Name and email for this device's profile. Saved in the browser only, until there is a server to sign in to. */
export function ProfileForm({ onClose }: { onClose: () => void }) {
  const profile = useStore((s) => s.profile)
  const setProfile = useStore((s) => s.setProfile)
  const notify = useStore((s) => s.notify)
  const [p, setP] = useState<Profile>(profile ?? { firstName: '', lastName: '', email: '' })
  const valid = p.firstName.trim() && EMAIL.test(p.email.trim())
  const save = () => {
    if (!valid) return
    setProfile({ firstName: p.firstName.trim(), lastName: p.lastName.trim(), email: p.email.trim().toLowerCase() })
    notify(profile ? 'Profile saved' : `Welcome, ${p.firstName.trim()}`)
    onClose()
  }
  return (
    <Modal title={profile ? 'Your profile' : 'Set up your account'} onClose={onClose}>
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); save() }}>
        <div className="field-row">
          <Field label="First name"><input className="input" value={p.firstName} onChange={(e) => setP({ ...p, firstName: e.target.value })} autoFocus autoComplete="given-name" /></Field>
          <Field label="Last name"><input className="input" value={p.lastName} onChange={(e) => setP({ ...p, lastName: e.target.value })} autoComplete="family-name" /></Field>
        </div>
        <Field label="Email" help="Your account is tied to this email. For now it stays in this browser; signing in from other devices comes next.">
          <input className="input" type="email" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} autoComplete="email" />
        </Field>
        <FormFooter
          danger={profile && <button type="button" className="btn danger" onClick={() => { setProfile(null); onClose() }}>Remove profile</button>}
          secondary={<button type="button" className="btn" onClick={onClose}>Cancel</button>}
          primary={<button type="submit" className="btn primary" disabled={!valid}>{profile ? 'Save profile' : 'Create account'}</button>}
        />
      </form>
    </Modal>
  )
}

/** Bottom of the sidebar: who is signed in, with Settings, theme and profile inside. */
export function AccountButton() {
  const s = useStore()
  const pop = usePopover()
  const [editing, setEditing] = useState(false)
  const [inviting, setInviting] = useState(false)
  const dark = s.theme === 'dark' || (s.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const p = s.profile
  const a = useAuth()
  const session = a.session

  return (
    <div className="acct" ref={pop.ref}>
      {pop.open && (
        <div className="menu acct-menu" role="menu">
          {session ? (
            <div className="menu-head">
              <div className="acct-name">{session.name}</div>
              <div className="acct-mail">{session.email}</div>
            </div>
          ) : (
            <>
              <div className="menu-head">
                <div className="acct-name">{p ? `${p.firstName} ${p.lastName}`.trim() : 'Guest'}</div>
                <div className="acct-mail">Saved on this device only</div>
              </div>
              <button role="menuitem" className="save-item" onClick={() => { pop.setOpen(false); a.open('signup') }}><CloudUpload size={15} strokeWidth={1.6} /> Save your data — sign in</button>
              <button role="menuitem" onClick={() => { pop.setOpen(false); a.open('login') }}><LogIn size={15} strokeWidth={1.6} /> Log in</button>
              <div className="menu-sep" />
            </>
          )}
          <button role="menuitem" onClick={() => { pop.setOpen(false); s.setPage('settings') }}><Settings size={15} strokeWidth={1.6} /> Settings</button>
          <button role="menuitem" onClick={() => { pop.setOpen(false); setEditing(true) }}><UserPen size={15} strokeWidth={1.6} /> {p ? 'Edit profile' : 'Your name'}</button>
          <div className="menu-label">Show amounts in</div>
          <div className="cur-switch" role="radiogroup" aria-label="Show amounts in">
            {DISPLAY_CURRENCIES.map((c) => {
              const on = (s.displayCurrency || s.currency) === c.code
              return (
                <button key={c.code} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => { s.setDisplayCurrency(c.code); s.notify(c.code === s.currency ? `Showing amounts in ${c.code}` : `Showing amounts in ${c.code} · 1 ${s.currency} = ${rateBetween(s.rates, s.currency, c.code).toLocaleString(undefined, { maximumFractionDigits: 4 })} ${c.code}`) }}>
                  <span className="flag" aria-hidden>{c.flag}</span>{c.code}{on && <Check size={12} />}
                </button>
              )
            })}
          </div>
          <div className="menu-sep" />
          <button role="menuitem" onClick={() => { pop.setOpen(false); setInviting(true) }}><Gift size={15} strokeWidth={1.6} /> Invite friends</button>
          <button role="menuitem" onClick={() => s.setTheme(dark ? 'light' : 'dark')}>
            {dark ? <Sun size={15} strokeWidth={1.6} /> : <Moon size={15} strokeWidth={1.6} />} {dark ? 'Light mode' : 'Dark mode'}
          </button>
          {session && (
            <button role="menuitem" onClick={async () => { pop.setOpen(false); await auth.logOut(); a.setSession(null); s.notify('Logged out. Your data stays on this device.') }}><LogOut size={15} strokeWidth={1.6} /> Log out</button>
          )}
        </div>
      )}
      <button className={`acct-btn ${p ? '' : 'setup'} ${pop.open || s.page === 'settings' ? 'on' : ''}`} onClick={() => pop.setOpen(!pop.open)} aria-haspopup="menu" aria-expanded={pop.open}>
        <span className="avatar">{p ? initials(p) : <UserRound size={15} strokeWidth={1.6} />}</span>
        {p ? (
          <span className="acct-text"><span className="acct-name">{p.firstName} {p.lastName}</span><span className="acct-mail">{session ? p.email : 'Guest · this device'}</span></span>
        ) : (
          <span className="acct-text"><span className="acct-name">Guest</span><span className="acct-mail">Not saved to an account</span></span>
        )}
        <ChevronsUpDown size={14} className="faint" />
      </button>
      {editing && <ProfileForm onClose={() => setEditing(false)} />}
      {inviting && <InviteSheet onClose={() => setInviting(false)} />}
      <SaveNudge />
    </div>
  )
}

/** After real progress (the first income), a quiet, dismissable prompt to save. Never blocks. */
function SaveNudge() {
  const session = useAuth((x) => x.session)
  const open = useAuth((x) => x.open)
  const screen = useAuth((x) => x.screen)
  const show = useStore((x) => !x.saveNudgeDismissed && x.incomes.length > 0)
  const dismiss = useStore((x) => x.dismissSaveNudge)
  if (session || !show || screen) return null
  return (
    <div className="save-nudge" role="status">
      <CloudUpload size={16} strokeWidth={1.6} />
      <div>
        <b>Nice, your first income is in.</b>
        <span>Save your data so it’s safe if this browser is cleared.</span>
        <button className="link" onClick={() => open('signup')}>Save — sign in</button>
      </div>
      <button className="icon-btn" aria-label="Not now" onClick={dismiss}><X size={14} /></button>
    </div>
  )
}
