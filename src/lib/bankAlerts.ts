import type { Account, BankItem, Transaction } from './types'
import { addDays, convert, parseMoney, todayISO, toISO } from './format'
import { guessCategory } from './categories'

/**
 * Bank alerts → transactions. People forward or paste the debit/credit alerts their bank already
 * sends by SMS or email, and Kash reads them on the device. No bank login, no password, no scraping.
 * Handles the common shapes: "Key: value" alerts (Acct / Amt / Desc / Date / Bal), and sentences
 * like "You spent £12.40 at Corner Shop on 08/12/2026" or "Your account ending 4821 was credited with $1,200.00".
 */

export interface ParsedAlert {
  fp: string
  date: string
  /** Signed, in the currency written: negative = money out. */
  amount: number
  currency?: string
  description: string
  /** Last digits of the account, when the alert shows them. */
  accountHint?: string
  balanceAfter?: number
  raw: string
}

const KEYS = 'acct|a\\/c|account(?: no| number)?|amt|amount|desc|description|narration|narr|remarks?|details|date|time|date ?& ?time|value date|(?:avail(?:able)?\\.? ?)?bal(?:ance)?|ref(?:erence)?|txn|trans(?:action)?(?: type)?|type|location|merchant|from|to'
const KEY_RE = new RegExp(`(?:^|[\\s|;,])(${KEYS})\\s*[:=]\\s*`, 'gi')

const OUT = /\b(debit(?:ed)?|dr|spent|paid|payment|purchase|withdrawal|withdrawn|sent|transfer(?:red)? to|pos|atm|charged?)\b/i
const IN = /\b(credit(?:ed)?|cr|received|deposit(?:ed)?|salary|refund(?:ed)?|transfer(?:red)? from|inflow|reversal)\b/i
const STRONG_OUT = /\b(debit(?:ed)?|dr)\b/i
const STRONG_IN = /\b(credit(?:ed)?|cr)\b/i

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Splits pasted text into single alerts: blank lines, or a new "Debit alert"/"Credit alert" header. */
export function splitAlerts(text: string): string[] {
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean)
  const out: string[] = []
  for (const b of blocks) {
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean)
    const structured = lines.filter((l) => new RegExp(`^(${KEYS})\\s*[:=]`, 'i').test(l)).length >= 2
    if (!structured && lines.length > 1 && lines.every((l) => parseMoney(l) && (OUT.test(l) || IN.test(l)))) {
      out.push(...lines) // several one-line SMS pasted together
      continue
    }
    // Several structured alerts run together: start a new one at each header.
    let cur: string[] = []
    for (const l of lines) {
      if (/^(debit|credit|dr|cr|txn)\b.*\balert\b|^\[?(debit|credit) alert/i.test(l) && cur.some((x) => /\d/.test(x))) {
        out.push(cur.join('\n'))
        cur = []
      }
      cur.push(l)
    }
    if (cur.length) out.push(cur.join('\n'))
  }
  return out
}

function fields(text: string): Record<string, string> {
  const hits = [...text.matchAll(KEY_RE)]
  const f: Record<string, string> = {}
  hits.forEach((m, i) => {
    const start = m.index! + m[0].length
    const end = i + 1 < hits.length ? hits[i + 1].index! : text.length
    const key = m[1].toLowerCase().replace(/\s+/g, ' ')
    const val = text.slice(start, end).replace(/\s*\n\s*/g, ' ').trim().replace(/[;,|]$/, '').trim()
    const k = /^(acct|a\/c|account)/.test(key) ? 'acct'
      : /^(amt|amount)$/.test(key) ? 'amt'
      : /^(desc|description|narration|narr|remarks?|details|merchant)$/.test(key) ? 'desc'
      : /bal/.test(key) ? 'bal'
      : /date|time/.test(key) ? 'date'
      : /^(txn|trans|transaction|type)/.test(key) ? 'type'
      : key
    if (!(k in f)) f[k] = val
  })
  return f
}

/** Day-first unless the numbers say otherwise, or the alert is in dollars (US banks write month first). */
export function readDate(text: string, today = todayISO(), usFirst = false): string | undefined {
  let m = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/)
  if (m) return toISO(new Date(+m[1], +m[2] - 1, +m[3]))
  m = text.match(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b/)
  if (m) {
    let [a, b] = [+m[1], +m[2]]
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]
    const monthFirst = b > 12 || (a <= 12 && usFirst)
    if (monthFirst) [a, b] = [b, a]
    if (b >= 1 && b <= 12 && a >= 1 && a <= 31) return toISO(new Date(y, b - 1, a))
  }
  m = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-]([A-Za-z]{3})[A-Za-z]*\.?[\s\-,]*(\d{4})?\b/)
  if (m && MONTHS.includes(m[2].toLowerCase())) return withYear(+m[1], MONTHS.indexOf(m[2].toLowerCase()), m[3], today)
  m = text.match(/\b([A-Za-z]{3})[A-Za-z]*\.?\s(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})?\b/)
  if (m && MONTHS.includes(m[1].toLowerCase())) return withYear(+m[2], MONTHS.indexOf(m[1].toLowerCase()), m[3], today)
  if (/\byesterday\b/i.test(text)) return addDays(today, -1)
  if (/\btoday\b/i.test(text)) return today
  return undefined
}

function withYear(day: number, month: number, year: string | undefined, today: string) {
  if (year) return toISO(new Date(+year, month, day))
  const y = +today.slice(0, 4)
  const d = toISO(new Date(y, month, day))
  return d > addDays(today, 2) ? toISO(new Date(y - 1, month, day)) : d
}

/** The direction: strong markers (debit/credit, DR/CR) first, then everyday words, whichever comes first. */
function direction(text: string, type?: string): -1 | 1 | 0 {
  for (const t of [type ?? '', text]) {
    const o = t.match(STRONG_OUT), i = t.match(STRONG_IN)
    if (o && (!i || o.index! < i.index!)) return -1
    if (i) return 1
  }
  const o = text.match(OUT), i = text.match(IN)
  if (o && (!i || o.index! < i.index!)) return -1
  if (i) return 1
  return 0
}

function cleanDesc(s: string) {
  return s
    .replace(/\s+/g, ' ')
    .replace(/\b(on|at)\s+\d.*$/i, '')
    .replace(/^(pos|web|nip|trf|transfer)\s*[/:-]\s*/i, (m) => m.toUpperCase().replace(/\s*[/:-]\s*$/, ' '))
    .replace(/[.;,]+$/, '')
    .trim()
    .slice(0, 80)
}

/**
 * The amount in a sentence: the first figure with a currency on it, else the first that isn't
 * account digits, a date or a time.
 */
function pickAmount(text: string, main: string) {
  const found: NonNullable<ReturnType<typeof parseMoney>>[] = []
  let rest = text
  let offset = 0
  for (let i = 0; i < 12; i++) {
    const m = parseMoney(rest, main)
    if (!m) break
    found.push({ ...m, index: m.index + offset })
    const step = m.index + Math.max(1, m.text.length)
    rest = rest.slice(step)
    offset += step
  }
  const withCur = found.find((m) => m.currency)
  if (withCur) return withCur
  return found.find((m) => {
    const before = text.slice(Math.max(0, m.index - 14), m.index).toLowerCase()
    const after = text.slice(m.index + m.text.length, m.index + m.text.length + 1)
    return !/(ending|ends|acct|account|a\/c|card|x|\*|#|ref|otp)\W*(in|with)?\W*$/.test(before) && !/[/:-]/.test(after) && !/[/:-]$/.test(before)
  }) ?? null
}

/** Reads one alert. Returns null when there's no amount or no direction to go on. */
export function parseAlert(raw: string, main = 'USD', today = todayISO()): ParsedAlert | null {
  const f = fields(raw)
  // Leave the balance out when looking for the amount.
  const noBal = raw.replace(/(avail(?:able)?\.?\s*)?bal(?:ance)?\s*[:=]?\s*[^\n]*?\d[\d,]*(?:\.\d+)?\s*(cr|dr)?/gi, ' ')
  const money = f.amt ? parseMoney(f.amt, main) : pickAmount(noBal, main)
  if (!money || money.amount <= 0) return null
  const dir = direction(raw, f.type ?? f.amt)
  if (!dir) return null
  const usFirst = money.currency === 'USD' || /\$/.test(raw)
  const date = readDate(f.date ?? raw, today, usFirst) ?? today
  let description = f.desc ?? ''
  if (!description) {
    const s = raw.replace(/\n/g, ' ')
    const m = s.match(dir < 0 ? /\b(?:at|to|for|with)\s+([A-Z0-9][\w&'.\- *]{1,40}?)(?=\s+(?:on|at|ref|via|using|with|from|\d)|[.,;]|$)/ : /\b(?:from|by|for)\s+([A-Z0-9][\w&'.\- *]{1,40}?)(?=\s+(?:on|at|ref|via|into|to|\d)|[.,;]|$)/)
    description = m?.[1] ?? (dir < 0 ? 'Card or transfer payment' : 'Money received')
  }
  description = cleanDesc(description) || (dir < 0 ? 'Payment' : 'Money in')
  const acctText = f.acct ?? raw
  const hint = acctText.match(/(?:ending(?: in)?|ends? (?:in|with)|#)\s*(\d{3,4})\b/i)?.[1] ?? acctText.match(/(?:x{2,}|\*{2,}|\.{2,})\s*(\d{2,4})\b/i)?.[1] ?? (f.acct ? f.acct.match(/(\d{2,4})\D*$/)?.[1] : undefined)
  const bal = f.bal ? parseMoney(f.bal, main) : null
  const amount = dir * money.amount
  return {
    fp: `${date}|${amount.toFixed(2)}|${(money.currency ?? '').toLowerCase()}|${description.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20)}`,
    date,
    amount,
    currency: money.currency,
    description,
    accountHint: hint,
    balanceAfter: bal?.amount,
    raw: raw.trim(),
  }
}

export function parseAlerts(text: string, main = 'USD', today = todayISO()) {
  const seen = new Set<string>()
  const out: ParsedAlert[] = []
  for (const block of splitAlerts(text)) {
    const a = parseAlert(block, main, today)
    if (a && !seen.has(a.fp)) { seen.add(a.fp); out.push(a) }
  }
  return out
}

/** Which account an alert belongs to: last digits first, then the bank or account name in the text. */
export function matchAccount(a: ParsedAlert, accounts: Account[], bankNames: Record<string, string> = {}): Account | undefined {
  const live = accounts.filter((x) => !x.archived)
  if (a.accountHint) {
    const hit = live.find((x) => x.last4 && (x.last4.endsWith(a.accountHint!) || a.accountHint!.endsWith(x.last4))) ?? live.find((x) => x.aliases?.some((al) => al.replace(/\D/g, '').endsWith(a.accountHint!)))
    if (hit) return hit
  }
  const text = a.raw.toLowerCase()
  const byBank = live.filter((x) => {
    const bank = (x.bankId && bankNames[x.bankId]) || x.institution
    return bank && bank.length > 2 && text.includes(bank.toLowerCase())
  })
  if (byBank.length === 1) return byBank[0]
  return live.find((x) => x.name.length > 3 && new RegExp(`\\b${x.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(a.raw))
}

/**
 * Alerts as review items in the main currency, with the account guessed and anything already in the
 * ledger (same amount within two days on that account) marked as a likely duplicate.
 */
export function toReviewItems(
  alerts: ParsedAlert[],
  ctx: { accounts: Account[]; transactions: Pick<Transaction, 'id' | 'date' | 'amount' | 'accountId'>[]; main: string; rates: Record<string, number>; defaultAccountId?: string; bankNames?: Record<string, string>; source?: BankItem['source'] },
): BankItem[] {
  return alerts.map((a) => {
    const acc = matchAccount(a, ctx.accounts, ctx.bankNames) ?? ctx.accounts.find((x) => x.id === ctx.defaultAccountId)
    const cur = a.currency ?? acc?.currency ?? ctx.main
    const conv = convert(Math.abs(a.amount), cur, ctx.main, ctx.rates)
    const amount = Math.sign(a.amount) * conv.amount
    const dup = ctx.transactions.find((t) => (!acc || t.accountId === acc.id) && Math.abs(t.amount - amount) < 0.01 + Math.abs(amount) * 0.005 && Math.abs((Date.parse(t.date) - Date.parse(a.date)) / 864e5) <= 2)
    return {
      id: `bk_${a.fp.replace(/[^a-z0-9]/gi, '').slice(-24)}`,
      fp: a.fp,
      date: a.date,
      accountId: acc?.id ?? '',
      accountGuessed: !!acc && acc.id !== ctx.defaultAccountId,
      amount,
      ...(cur !== ctx.main ? { original: { amount: Math.abs(a.amount), currency: cur, rate: conv.rate } } : {}),
      description: a.description,
      category: amount > 0 ? guessCategory(a.description, amount) : guessCategory(a.description),
      duplicateOf: dup?.id,
      source: ctx.source ?? 'alert',
      raw: a.raw,
    }
  })
}
