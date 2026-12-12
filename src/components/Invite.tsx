import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Share2 } from 'lucide-react'
import { INVITE_TEXT, inviteLink, refCode, shareUrl, type ShareTarget } from '../lib/invite'
import { useStore } from '../lib/store'
import { auth, useAuth } from '../lib/auth'
import { Modal } from './ui'

const TARGETS: { id: ShareTarget; label: string; mark: string; color: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp', mark: 'W', color: '#25D366' },
  { id: 'x', label: 'X', mark: '𝕏', color: 'var(--ink)' },
  { id: 'linkedin', label: 'LinkedIn', mark: 'in', color: '#0A66C2' },
  { id: 'facebook', label: 'Facebook', mark: 'f', color: '#1877F2' },
  { id: 'telegram', label: 'Telegram', mark: 'T', color: '#229ED9' },
]

/** Invite friends: copy the link, or share it to a network or through the device's own share sheet. */
export function InviteSheet({ onClose }: { onClose: () => void }) {
  const notify = useStore((s) => s.notify)
  const session = useAuth((a) => a.session)
  const server = useAuth((a) => !!a.serverInfo)
  // Server accounts share their account's code, so the server can credit them.
  const code = useMemo(() => session?.refCode ?? refCode(), [session])
  const link = inviteLink(code)
  const [joined, setJoined] = useState<number | null>(null)
  useEffect(() => { if (session?.refCode && auth.referrals) auth.referrals().then((r) => setJoined(r.joined)).catch(() => {}) }, [session])
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      const el = document.getElementById('invite-link') as HTMLInputElement | null
      el?.select()
      document.execCommand?.('copy')
    }
    setCopied(true)
    notify('Invite link copied')
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <Modal title="Invite friends" sub="Share Kashalo with people who juggle more than one account." onClose={onClose}>
      <div className="stack" style={{ gap: 18 }}>
        <div className="field">
          <div className="field-top"><label htmlFor="invite-link">Your invite link</label></div>
          <div className="invite-link">
            <input id="invite-link" className="input" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
            <button className={`btn ${copied ? '' : 'primary'}`} onClick={copy}>{copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}</button>
          </div>
          <div className="help">
            Your code is <b className="num">{code}</b>.{' '}
            {session?.refCode
              ? joined === null ? 'Friends who join with it are credited to you.' : joined === 0 ? 'No one has joined with it yet.' : `${joined} ${joined === 1 ? 'friend has' : 'friends have'} joined with it.`
              : server ? <>Friends are credited to you once you <button className="link" onClick={() => { onClose(); useAuth.getState().open('signup') }}>create an account</button>.</> : 'Friends who join with it are linked to you.'}
          </div>
        </div>

        <div>
          <div className="menu-label" style={{ padding: 0, marginBottom: 8 }}>Share to</div>
          <div className="share-grid">
            {TARGETS.map((t) => (
              <a key={t.id} className="share-btn" href={shareUrl(t.id, link)} target="_blank" rel="noopener noreferrer">
                <span className="share-mark" style={{ background: t.color, color: t.id === 'x' ? 'var(--surface)' : undefined }} aria-hidden>{t.mark}</span>
                {t.label}
              </a>
            ))}
            {canShare && (
              <button className="share-btn" onClick={() => navigator.share({ title: 'Kashalo', text: INVITE_TEXT, url: link }).catch(() => {})}>
                <span className="share-mark more" aria-hidden><Share2 size={14} /></span>
                More…
              </button>
            )}
          </div>
        </div>

        <div className="tiny faint">Opens each app’s own share screen with the link filled in. Nothing is posted until you post it.</div>
      </div>
    </Modal>
  )
}
