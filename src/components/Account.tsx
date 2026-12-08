import { useState } from 'react'
import { ChevronsUpDown, Moon, Settings, Sun, UserRound, UserPen } from 'lucide-react'
import { useStore, type Profile } from '../lib/store'
import { Field, Modal } from './ui'
import { usePopover } from './usePopover'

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
        <div className="grid g-2" style={{ gap: 12 }}>
          <Field label="First name"><input className="input" value={p.firstName} onChange={(e) => setP({ ...p, firstName: e.target.value })} autoFocus autoComplete="given-name" /></Field>
          <Field label="Last name"><input className="input" value={p.lastName} onChange={(e) => setP({ ...p, lastName: e.target.value })} autoComplete="family-name" /></Field>
        </div>
        <Field label="Email" help="Your account is tied to this email. For now it stays in this browser; signing in from other devices comes next.">
          <input className="input" type="email" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} autoComplete="email" />
        </Field>
        <div className="row">
          {profile && <button type="button" className="btn ghost danger" onClick={() => { setProfile(null); onClose() }}>Remove profile</button>}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={!valid}>{profile ? 'Save' : 'Create account'}</button>
        </div>
      </form>
    </Modal>
  )
}

/** Bottom of the sidebar: who is signed in, with Settings, theme and profile inside. */
export function AccountButton() {
  const s = useStore()
  const pop = usePopover()
  const [editing, setEditing] = useState(false)
  const dark = s.theme === 'dark' || (s.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const p = s.profile

  return (
    <div className="acct" ref={pop.ref}>
      {pop.open && (
        <div className="menu acct-menu" role="menu">
          {p ? (
            <div className="menu-head">
              <div className="acct-name">{p.firstName} {p.lastName}</div>
              <div className="acct-mail">{p.email}</div>
            </div>
          ) : (
            <button role="menuitem" onClick={() => { pop.setOpen(false); setEditing(true) }}><UserRound size={15} strokeWidth={1.6} /> Set up your account</button>
          )}
          <button role="menuitem" onClick={() => { pop.setOpen(false); s.setPage('settings') }}><Settings size={15} strokeWidth={1.6} /> Settings</button>
          {p && <button role="menuitem" onClick={() => { pop.setOpen(false); setEditing(true) }}><UserPen size={15} strokeWidth={1.6} /> Edit profile</button>}
          <button role="menuitem" onClick={() => s.setTheme(dark ? 'light' : 'dark')}>
            {dark ? <Sun size={15} strokeWidth={1.6} /> : <Moon size={15} strokeWidth={1.6} />} {dark ? 'Light mode' : 'Dark mode'}
          </button>
        </div>
      )}
      <button className={`acct-btn ${p ? '' : 'setup'} ${pop.open || s.page === 'settings' ? 'on' : ''}`} onClick={() => pop.setOpen(!pop.open)} aria-haspopup="menu" aria-expanded={pop.open}>
        <span className="avatar">{p ? initials(p) : <UserRound size={15} strokeWidth={1.6} />}</span>
        {p ? (
          <span className="acct-text"><span className="acct-name">{p.firstName} {p.lastName}</span><span className="acct-mail">{p.email}</span></span>
        ) : (
          <span className="acct-text"><span className="acct-name">Set up your account</span><span className="acct-mail">Settings and profile</span></span>
        )}
        <ChevronsUpDown size={14} className="faint" />
      </button>
      {editing && <ProfileForm onClose={() => setEditing(false)} />}
    </div>
  )
}
