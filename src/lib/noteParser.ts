import type { Account } from './types'
import { parseAmount, todayISO } from './format'

export type NoteEntry =
  | {
      kind: 'loan'
      line: string
      fingerprint: string
      date: string
      lenderId: string
      borrowerId: string
      amount: number
      reason: string
      mode: 'transfer' | 'covered'
    }
  | {
      kind: 'repayment'
      line: string
      fingerprint: string
      date: string
      fromId: string
      toId: string
      amount: number
      reason: string
    }
  | { kind: 'unclear'; line: string; fingerprint: string; why: string }

/** Stable id for a note line so the same line is never imported twice. */
export function fingerprint(line: string) {
  const s = line.trim().toLowerCase().replace(/\s+/g, ' ')
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

interface Mention {
  account: Account
  index: number
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function mentions(line: string, accounts: Account[]): Mention[] {
  const found: Mention[] = []
  const lower = line.toLowerCase()
  for (const a of accounts.filter((x) => !x.archived)) {
    const names = [a.name, ...a.aliases].filter((x) => x.length >= 3).sort((x, y) => y.length - x.length)
    let best = -1
    for (const n of names) {
      const m = new RegExp(`(^|[^a-z0-9])${escapeRe(n.toLowerCase())}(?![a-z0-9])`).exec(lower)
      if (m && (best === -1 || m.index < best)) best = m.index + m[1].length
    }
    if (best >= 0) found.push({ account: a, index: best })
  }
  return found.sort((x, y) => x.index - y.index)
}

const DATE_RE = /^\s*(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s*[:\-–—]?\s*/

function parseDate(token: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(token)) return token
  const [m, d, y] = token.split('/').map(Number)
  const year = y ? (y < 100 ? 2000 + y : y) : new Date().getFullYear()
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function reasonFrom(line: string, accounts: Mention[]): string {
  const paren = line.match(/\(([^)]+)\)/)
  const afterFor = line.match(/\bfor\s+(?:the\s+)?(.+)$/i)
  const afterDash = line.match(/\s[—–-]\s+(.+)$/)
  let r = (afterDash?.[1] ?? afterFor?.[1] ?? '').trim()
  for (const m of accounts) r = r.replace(new RegExp(`^${escapeRe(m.account.name)}\\s*`, 'i'), '')
  r = r.replace(/^[—–\-:\s]+/, '').replace(/\(([^)]+)\)/, '$1').replace(/[.\s]+$/, '').trim()
  if (!r && paren) r = paren[1]
  return r ? r[0].toUpperCase() + r.slice(1) : 'Note entry'
}

/**
 * Reads one free-text line such as:
 *   "Bills -> Everyday 120 for groceries"
 *   "Took 240 from Emergency Fund to Everyday for the vet"
 *   "Everyday borrowed 60 from Travel for concert tickets"
 *   "Cash covered 40 for Everyday"  /  "Bills paid 18.99 for Everyday"
 *   "Sent 120 Everyday -> Bills"  (a repayment)
 */
export function parseNoteLine(raw: string, accounts: Account[]): NoteEntry | null {
  const line = raw.trim()
  if (!line || line.startsWith('#') || line.startsWith('//')) return null
  const fp = fingerprint(line)
  let body = line.replace(/^[-*•✓✔]\s*/, '')
  let date = todayISO()
  const dm = body.match(DATE_RE)
  if (dm) {
    date = parseDate(dm[1])
    body = body.slice(dm[0].length)
  }
  const ms = mentions(body, accounts)
  const amountMatch = body
    .replace(/\d{4}-\d{2}-\d{2}/g, '')
    .match(/(?:[$£€₦₵]|ksh|r)?\s?\d[\d,]*(?:\.\d+)?\s?k?\b/i)
  const amount = amountMatch ? parseAmount(amountMatch[0]) : null
  if (!amount || amount <= 0) return { kind: 'unclear', line, fingerprint: fp, why: 'No amount found' }
  const uniq = ms.filter((m, i) => ms.findIndex((x) => x.account.id === m.account.id) === i)
  if (uniq.length < 2) return { kind: 'unclear', line, fingerprint: fp, why: 'Needs two accounts' }
  const [first, second] = uniq
  const lower = body.toLowerCase()
  const reason = reasonFrom(body, uniq)

  const isRepay = /\b(sent back|paid back|repaid|repay|returned|settled|refunded|sent)\b/.test(lower)
  if (isRepay) {
    return { kind: 'repayment', line, fingerprint: fp, date, fromId: first.account.id, toId: second.account.id, amount, reason }
  }

  // "X borrowed N from Y" — X is the borrower
  if (/\bborrow(ed|s)?\b/.test(lower)) {
    const fromIdx = lower.search(/\bfrom\b/)
    const lender = uniq.find((m) => m.index > fromIdx && fromIdx >= 0) ?? second
    const borrower = uniq.find((m) => m.account.id !== lender.account.id)!
    return { kind: 'loan', line, fingerprint: fp, date, lenderId: lender.account.id, borrowerId: borrower.account.id, amount, reason, mode: 'transfer' }
  }
  // "X covered/paid N for Y" — X paid a cost that belongs to Y
  if (/\b(covered|paid|cover|fronted)\b/.test(lower) && /\bfor\b/.test(lower)) {
    return { kind: 'loan', line, fingerprint: fp, date, lenderId: first.account.id, borrowerId: second.account.id, amount, reason, mode: 'covered' }
  }
  // "took N from Y to X" / "from Y" — Y is the lender
  const fromIdx = lower.search(/\bfrom\b/)
  if (fromIdx >= 0) {
    const lender = uniq.find((m) => m.index > fromIdx) ?? first
    const borrower = uniq.find((m) => m.account.id !== lender.account.id)!
    return { kind: 'loan', line, fingerprint: fp, date, lenderId: lender.account.id, borrowerId: borrower.account.id, amount, reason, mode: 'transfer' }
  }
  // "Y -> X" / "Y to X": money moved from first to second
  return { kind: 'loan', line, fingerprint: fp, date, lenderId: first.account.id, borrowerId: second.account.id, amount, reason, mode: 'transfer' }
}

export function parseNote(text: string, accounts: Account[]) {
  return text
    .split('\n')
    .map((l) => parseNoteLine(l, accounts))
    .filter((x): x is NoteEntry => x !== null)
}

/** Adds one dated line to the end of the shared note, e.g. a voice note: "2026-12-08 Bills -> Everyday 20 for lunch". */
export function appendNoteLine(note: string, line: string, date: string) {
  const clean = line.replace(/\s+/g, ' ').trim()
  if (!clean) return note
  const body = note.replace(/\s+$/, '')
  return `${body ? body + '\n' : ''}${date} ${clean}\n`
}
