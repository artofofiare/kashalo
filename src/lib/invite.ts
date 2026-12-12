/**
 * Invite friends. A share link with a referral code. The app address is app.kashalo.com, a
 * placeholder until that domain is live; set VITE_APP_URL (for example http://localhost:5173)
 * to try links locally. The code is random, so nothing personal goes in the link. When someone
 * signs up after following a link, the Kashalo server credits the person who shared it.
 */

export const APP_URL = ((import.meta.env?.VITE_APP_URL as string | undefined) || 'https://app.kashalo.com').replace(/\/$/, '')
const KEY = 'kashalo:ref'
const FROM = 'kashalo:referredBy'
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O or 1/I

export function newRefCode(rand: () => number = Math.random) {
  return Array.from({ length: 6 }, () => ALPHABET[Math.floor(rand() * ALPHABET.length)]).join('')
}

/** The code of whoever invited this device, if anyone. */
export const referredBy = () => localStorage.getItem(FROM) ?? undefined

/** The inviter's first name, from the Kashalo server, for "Ada invited you". */
export async function inviterName(code = referredBy()) {
  if (!code) return null
  try {
    const r = await fetch(`/api/invite/${encodeURIComponent(code)}`, { credentials: 'same-origin' })
    if (!r.ok) return null
    return ((await r.json()) as { firstName: string | null }).firstName
  } catch { return null }
}

/** This device's own invite code (guests and local accounts). Server accounts use their account's code. */
export function refCode() {
  let c = localStorage.getItem(KEY)
  if (!c || !/^[A-Z2-9]{6}$/.test(c)) {
    c = newRefCode()
    localStorage.setItem(KEY, c)
  }
  return c
}

export const inviteLink = (code = refCode(), base = APP_URL) => `${base}/?ref=${encodeURIComponent(code)}`

export const INVITE_TEXT = 'I use Kashalo to see all my accounts in one place and keep the money I move between them balanced. Try it:'

export type ShareTarget = 'x' | 'whatsapp' | 'linkedin' | 'facebook' | 'telegram'

/** Each network's own share address. Opens their composer with the link filled in; nothing is posted until the person posts it. */
export function shareUrl(target: ShareTarget, link: string, text = INVITE_TEXT) {
  const u = encodeURIComponent(link)
  const t = encodeURIComponent(text)
  switch (target) {
    case 'x': return `https://x.com/intent/post?text=${t}&url=${u}`
    case 'whatsapp': return `https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`
    case 'linkedin': return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`
    case 'facebook': return `https://www.facebook.com/sharer/sharer.php?u=${u}`
    case 'telegram': return `https://t.me/share/url?url=${u}&text=${t}`
  }
}

/** Remembers who invited this device, from ?ref= on the first visit, and tidies the address bar. */
export function captureReferral(loc: Location = window.location) {
  const p = new URLSearchParams(loc.search)
  const r = p.get('ref')
  if (!r || !/^[A-Z2-9]{6}$/i.test(r)) return null
  if (!localStorage.getItem(FROM) && r.toUpperCase() !== localStorage.getItem(KEY)) localStorage.setItem(FROM, r.toUpperCase())
  p.delete('ref')
  const q = p.toString()
  history.replaceState(null, '', `${loc.pathname}${q ? `?${q}` : ''}${loc.hash}`)
  return r.toUpperCase()
}
