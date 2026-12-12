import { useState } from 'react'
import { Check, ChevronsUpDown, CloudUpload, Gift, LogIn, LogOut, Moon, Settings, Sun, UserRound, UserPen, X } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { signOut } from '../lib/accountData'
import { DISPLAY_CURRENCIES, rateBetween } from '../lib/format'
import { useStore, type Profile } from '../lib/store'
import { usePopover } from './usePopover'
import { InviteSheet } from './Invite'


export function initials(p: Profile) {
  return ((p.firstName[0] ?? '') + (p.lastName[0] ?? '')).toUpperCase() || p.email[0]?.toUpperCase() || '?'
}

/** Bottom of the sidebar: who is signed in, with Settings, theme and profile inside. */
export function AccountButton() {
  const s = useStore()
  const pop = usePopover()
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
          <button role="menuitem" onClick={() => { pop.setOpen(false); s.setPage('profile') }}><UserPen size={15} strokeWidth={1.6} /> Profile</button>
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
            <button role="menuitem" onClick={async () => { pop.setOpen(false); await signOut(); useStore.getState().notify('Logged out. Log back in any time to pick up where you left off.') }}><LogOut size={15} strokeWidth={1.6} /> Log out</button>
          )}
        </div>
      )}
      <button className={`acct-btn ${p ? '' : 'setup'} ${pop.open || s.page === 'settings' || s.page === 'profile' ? 'on' : ''}`} onClick={() => pop.setOpen(!pop.open)} aria-haspopup="menu" aria-expanded={pop.open}>
        <span className="avatar">{p?.avatar ? <img src={p.avatar} alt="" /> : p ? initials(p) : <UserRound size={15} strokeWidth={1.6} />}</span>
        {p ? (
          <span className="acct-text"><span className="acct-name">{p.firstName} {p.lastName}</span><span className="acct-mail">{session ? p.email || session.email : 'Guest · this device'}</span></span>
        ) : (
          <span className="acct-text"><span className="acct-name">Guest</span><span className="acct-mail">Not saved to an account</span></span>
        )}
        <ChevronsUpDown size={14} className="faint" />
      </button>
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
