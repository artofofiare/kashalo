import type { Account, ForeignAmount, FxSetting } from './types'
import { CURRENCIES, parseAmount, todayISO } from './format'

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
      /** The line was ticked (✅), so the loan is already paid back. */
      paid?: boolean
      original?: ForeignAmount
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
      original?: ForeignAmount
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
export interface NoteOptions {
  /** Second currency: amounts written in it are converted at this rate. */
  fx?: FxSetting | null
  /** Plan bucket names and the account each stands for, so "Rewards owes Growth" reads. */
  buckets?: { name: string; accountId: string }[]
}

/** Accounts with plan bucket names added as extra nicknames. */
function withBuckets(accounts: Account[], buckets: NoteOptions['buckets']) {
  if (!buckets?.length) return accounts
  const taken = new Set(accounts.map((a) => a.name.toLowerCase()))
  return accounts.map((a) => {
    const extra = buckets.filter((b) => b.accountId === a.id && !taken.has(b.name.toLowerCase())).map((b) => b.name)
    return extra.length ? { ...a, aliases: [...a.aliases, ...extra] } : a
  })
}

/** Prefixes that mark an amount as written in the second currency, e.g. "N", "₦", "NGN" for naira. */
export function fxPrefixes(fx: FxSetting) {
  const sym = CURRENCIES[fx.currency]?.symbol
  const out = [fx.currency, sym].filter(Boolean) as string[]
  if (fx.currency === 'NGN') out.push('N')
  return out
}

export function parseNoteLine(raw: string, accountsIn: Account[], opts: NoteOptions = {}): NoteEntry | null {
  const line = raw.trim()
  if (!line || line.startsWith('#') || line.startsWith('//')) return null
  const fp = fingerprint(line)
  const accounts = withBuckets(accountsIn, opts.buckets)
  const paid = /✅|☑️|✔️/.test(line)
  let body = line.replace(/^[-*•✓✔]\s*/, '').replace(/\s*(✅|☑️|✔️|🚧|⏳)\s*/g, ' ').trim()
  // "Rewards (Fidelity) owes …": the account in brackets wins over the bucket name before it.
  body = body.replace(/\b([A-Za-z][\w&]*)\s*\(([^)]+)\)/g, (m, _bucket: string, inner: string) => (mentions(inner, accountsIn).length ? inner : m))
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
  let amount = amountMatch ? parseAmount(amountMatch[0]) : null
  if (!amount || amount <= 0) return { kind: 'unclear', line, fingerprint: fp, why: 'No amount found' }
  let original: ForeignAmount | undefined
  if (opts.fx && opts.fx.rate > 0 && amountMatch) {
    const at = body.replace(/\d{4}-\d{2}-\d{2}/g, (d) => ' '.repeat(d.length)).indexOf(amountMatch[0])
    const before = body.slice(Math.max(0, at - 4), at + amountMatch[0].search(/\d/)).replace(/\s+$/, '')
    if (fxPrefixes(opts.fx).some((p) => before.toUpperCase().endsWith(p.toUpperCase()) && !/[a-z]$/i.test(before.slice(0, before.length - p.length)))) {
      original = { amount, currency: opts.fx.currency, rate: opts.fx.rate }
      amount = +(amount / opts.fx.rate).toFixed(2)
    }
  }
  const uniq = ms.filter((m, i) => ms.findIndex((x) => x.account.id === m.account.id) === i)
  if (uniq.length < 2) return { kind: 'unclear', line, fingerprint: fp, why: 'Needs two accounts' }
  const [first, second] = uniq
  const lower = body.toLowerCase()
  const reason = reasonFrom(body, uniq)

  const extra = { ...(original ? { original } : {}), ...(paid ? { paid } : {}) }

  // "X owes Y N for Z" — X is the borrower
  if (/\bowe[sd]?\b/.test(lower)) {
    const at = lower.search(/\bowe[sd]?\b/)
    const borrower = [...uniq].reverse().find((m) => m.index < at) ?? first
    const lender = uniq.find((m) => m.index > at && m.account.id !== borrower.account.id) ?? second
    return { kind: 'loan', line, fingerprint: fp, date, lenderId: lender.account.id, borrowerId: borrower.account.id, amount, reason, mode: 'covered', ...extra }
  }

  const isRepay = /\b(sent back|paid back|repaid|repay|returned|settled|refunded|sent)\b/.test(lower)
  if (isRepay) {
    return { kind: 'repayment', line, fingerprint: fp, date, fromId: first.account.id, toId: second.account.id, amount, reason, ...(original ? { original } : {}) }
  }

  // "X borrowed N from Y" — X is the borrower
  if (/\bborrow(ed|s)?\b/.test(lower)) {
    const fromIdx = lower.search(/\bfrom\b/)
    const lender = uniq.find((m) => m.index > fromIdx && fromIdx >= 0) ?? second
    const borrower = uniq.find((m) => m.account.id !== lender.account.id)!
    return { kind: 'loan', line, fingerprint: fp, date, lenderId: lender.account.id, borrowerId: borrower.account.id, amount, reason, mode: 'transfer', ...extra }
  }
  // "X covered/paid N for Y" — X paid a cost that belongs to Y
  if (/\b(covered|paid|cover|fronted)\b/.test(lower) && /\bfor\b/.test(lower)) {
    return { kind: 'loan', line, fingerprint: fp, date, lenderId: first.account.id, borrowerId: second.account.id, amount, reason, mode: 'covered', ...extra }
  }
  // "took N from Y to X" / "from Y" — Y is the lender
  const fromIdx = lower.search(/\bfrom\b/)
  if (fromIdx >= 0) {
    const lender = uniq.find((m) => m.index > fromIdx) ?? first
    const borrower = uniq.find((m) => m.account.id !== lender.account.id)!
    return { kind: 'loan', line, fingerprint: fp, date, lenderId: lender.account.id, borrowerId: borrower.account.id, amount, reason, mode: 'transfer', ...extra }
  }
  // "Y -> X" / "Y to X": money moved from first to second
  return { kind: 'loan', line, fingerprint: fp, date, lenderId: first.account.id, borrowerId: second.account.id, amount, reason, mode: 'transfer', ...extra }
}

export function parseNote(text: string, accounts: Account[], opts: NoteOptions = {}) {
  return text
    .split('\n')
    .map((l) => parseNoteLine(l, accounts, opts))
    .filter((x): x is NoteEntry => x !== null)
}

/** Adds one dated line to the end of the shared note, e.g. a voice note: "2026-12-08 Bills -> Everyday 20 for lunch". */
export function appendNoteLine(note: string, line: string, date: string) {
  const clean = line.replace(/\s+/g, ' ').trim()
  if (!clean) return note
  const body = note.replace(/\s+$/, '')
  return `${body ? body + '\n' : ''}${date} ${clean}\n`
}
