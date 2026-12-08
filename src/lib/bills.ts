import type { Bill, Cadence, StatementRow, Transaction } from './types'
import { addDays, daysBetween, prettyDate, todayISO } from './format'

/** Days between payments for each cadence, and the window a real interval may fall in. */
export const CADENCE: Record<Cadence, { days: number; min: number; max: number; perMonth: number; label: string }> = {
  weekly: { days: 7, min: 6, max: 8, perMonth: 52 / 12, label: 'Weekly' },
  monthly: { days: 30, min: 26, max: 35, perMonth: 1, label: 'Monthly' },
  quarterly: { days: 91, min: 84, max: 98, perMonth: 1 / 3, label: 'Every 3 months' },
  yearly: { days: 365, min: 350, max: 380, perMonth: 1 / 12, label: 'Yearly' },
}

const NOT_BILLS = new Set(['Transfer', 'Salary', 'Side income', 'Investing', 'Income'])

/** A stable key for a payee: "Netflix.com 8832 LOS GATOS" and "NETFLIX" both become "netflix". */
export function payeeKey(description: string) {
  return description
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\.(com|net|io|co)\b/g, '')
    .replace(/[#*]?\d[\d\-/:.]*/g, ' ')
    .replace(/[^a-z&' ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !['the', 'pos', 'debit', 'card', 'purchase', 'payment', 'ach', 'online', 'ref'].includes(w))
    .slice(0, 3)
    .join(' ')
    .trim()
}

/** Steps a due date forward by one cadence. Monthly keeps the day of the month where it can. */
export function stepDate(iso: string, cadence: Cadence, times = 1) {
  if (cadence === 'weekly') return addDays(iso, 7 * times)
  const months = cadence === 'monthly' ? times : cadence === 'quarterly' ? 3 * times : 12 * times
  const [y, m, d] = iso.split('-').map(Number)
  const target = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(d, last))
  return target.toISOString().slice(0, 10)
}

/** The next due date on or after `today`. */
export function nextDue(bill: Pick<Bill, 'nextDate' | 'cadence'>, today = todayISO()) {
  return dueAfter(bill, today, true)
}

/** The first due date after `date` (or on it, with `orSame`). Steps from the original date so the 31st stays the 31st. */
export function dueAfter(bill: Pick<Bill, 'nextDate' | 'cadence'>, date: string, orSame = false) {
  let d = bill.nextDate
  for (let i = 1; (orSame ? d < date : d <= date) && i < 1200; i++) d = stepDate(bill.nextDate, bill.cadence, i)
  return d
}

export const monthlyCost = (b: Pick<Bill, 'amount' | 'cadence'>) => b.amount * CADENCE[b.cadence].perMonth
export const monthlyTotal = (bills: Bill[]) => bills.reduce((x, b) => x + monthlyCost(b), 0)

/** Bills due within `days` of today, soonest first. */
export function dueWithin(bills: Bill[], days: number, today = todayISO()) {
  return bills
    .map((b) => ({ bill: b, due: nextDue(b, today) }))
    .filter((x) => daysBetween(today, x.due) <= days)
    .sort((a, b) => a.due.localeCompare(b.due))
}

/** Bills whose reminder window has started. */
export const toRemind = (bills: Bill[], today = todayISO()) =>
  bills.map((b) => ({ bill: b, due: nextDue(b, today) })).filter((x) => daysBetween(today, x.due) <= x.bill.remindDays)

export interface BillSuggestion {
  key: string
  name: string
  amount: number
  cadence: Cadence
  nextDate: string
  lastDate: string
  accountId?: string
  category?: string
  count: number
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * Spots charges that repeat: the same payee, a similar amount (within 20% of the usual),
 * and a regular gap between them. Needs at least two payments, or three for weekly.
 */
export function detectRecurring(
  txns: Pick<Transaction, 'date' | 'amount' | 'description' | 'category' | 'accountId' | 'kind'>[],
  rows: Pick<StatementRow, 'date' | 'amount' | 'description' | 'category'>[] = [],
  today = todayISO(),
): BillSuggestion[] {
  const out = new Map<string, { name: string; items: { date: string; amount: number; accountId?: string; category?: string }[] }>()
  const add = (date: string, amount: number, description: string, category?: string, accountId?: string) => {
    if (amount >= 0 || (category && NOT_BILLS.has(category))) return
    const key = payeeKey(description)
    if (!key) return
    const g = out.get(key) ?? { name: description.split(/[·|]|\s{2,}/)[0].trim(), items: [] }
    if (!g.items.some((i) => i.date === date && Math.abs(i.amount + amount) < 0.01)) g.items.push({ date, amount: -amount, accountId, category })
    out.set(key, g)
  }
  for (const t of txns) if (t.kind !== 'transfer') add(t.date, t.amount, t.description, t.category, t.accountId)
  for (const r of rows) add(r.date, r.amount, r.description, r.category)

  const found: BillSuggestion[] = []
  for (const [key, g] of out) {
    if (g.items.length < 2) continue
    const items = [...g.items].sort((a, b) => a.date.localeCompare(b.date))
    const usual = median(items.map((i) => i.amount))
    if (items.some((i) => Math.abs(i.amount - usual) > usual * 0.2)) continue
    const gaps = items.slice(1).map((i, k) => daysBetween(items[k].date, i.date))
    const gap = median(gaps)
    const cadence = (Object.keys(CADENCE) as Cadence[]).find((c) => gap >= CADENCE[c].min && gap <= CADENCE[c].max)
    if (!cadence) continue
    if (gaps.some((x) => x < CADENCE[cadence].min * 0.7 || x > CADENCE[cadence].max * 1.3)) continue
    if (cadence === 'weekly' && items.length < 3) continue
    const last = items[items.length - 1]
    // Stopped? Skip anything that missed two cycles.
    if (daysBetween(last.date, today) > CADENCE[cadence].days * 2 + 5) continue
    found.push({
      key,
      name: g.name,
      amount: +usual.toFixed(2),
      cadence,
      lastDate: last.date,
      nextDate: nextDue({ nextDate: stepDate(last.date, cadence), cadence }, today),
      accountId: last.accountId,
      category: last.category,
      count: items.length,
    })
  }
  return found.sort((a, b) => a.nextDate.localeCompare(b.nextDate))
}

/** "Due today", "In 3 days", "2 days late", or the date when it's further off. */
export function dueLabel(due: string, today = todayISO()) {
  const d = daysBetween(today, due)
  if (d < 0) return { text: `${-d} day${d === -1 ? '' : 's'} late`, tone: 'bad' }
  if (d === 0) return { text: 'Due today', tone: 'warn' }
  if (d === 1) return { text: 'Tomorrow', tone: 'warn' }
  if (d <= 7) return { text: `In ${d} days`, tone: 'warn' }
  return { text: prettyDate(due), tone: '' }
}
