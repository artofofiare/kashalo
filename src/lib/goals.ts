import type { Account, Goal, Limit, Plan, Transaction } from './types'
import { CATEGORIES } from './categories'
import { convert, daysBetween, monthKey, parseMoney, todayISO } from './format'

/** Everyday words that cover more than one ledger category. */
export const CATEGORY_GROUPS: Record<string, string[]> = {
  Food: ['Groceries', 'Dining'],
  Bills: ['Rent', 'Utilities', 'Subscriptions'],
  Fun: ['Entertainment', 'Dining', 'Shopping'],
}
export const LIMIT_CATEGORIES = [...Object.keys(CATEGORY_GROUPS), ...CATEGORIES.filter((c) => !['Salary', 'Side income', 'Transfer', 'Investing'].includes(c))]

const covers = (category: string) => CATEGORY_GROUPS[category] ?? [category]

/** What a limit has used this month: spending in its categories, from the bucket's accounts when it has one. */
export function limitStatus(limit: Limit, txns: Transaction[], plan: Plan | null, today = todayISO()) {
  const month = monthKey(today)
  const cats = new Set(covers(limit.category))
  const accounts = limit.bucketId ? new Set(plan?.buckets.find((b) => b.id === limit.bucketId)?.accountIds ?? []) : null
  const spent = txns
    .filter((t) => t.amount < 0 && t.kind !== 'transfer' && cats.has(t.category) && monthKey(t.date) === month && (!accounts || accounts.size === 0 || accounts.has(t.accountId)))
    .reduce((x, t) => x - t.amount, 0)
  const pct = limit.amount > 0 ? (spent / limit.amount) * 100 : 0
  const level: 'ok' | 'near' | 'over' = pct >= 100 ? 'over' : pct >= 80 ? 'near' : 'ok'
  // Where it's heading at this pace, for "on track to go over".
  const day = Number(today.slice(8, 10))
  const daysInMonth = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate()
  const pace = day > 0 ? (spent / day) * daysInMonth : spent
  return { spent, pct, level, left: limit.amount - spent, pace }
}

/** How a goal is going: saved so far (from its account or bucket), and what's needed each month to make the date. */
export function goalStatus(goal: Goal, balance: Record<string, number>, plan: Plan | null, today = todayISO()) {
  const ids = goal.accountId ? [goal.accountId] : goal.bucketId ? plan?.buckets.find((b) => b.id === goal.bucketId)?.accountIds ?? [] : []
  const saved = Math.max(0, ids.reduce((x, id) => x + (balance[id] ?? 0), 0))
  const pct = goal.target > 0 ? Math.min(100, (saved / goal.target) * 100) : 0
  const daysLeft = daysBetween(today, goal.date)
  const monthsLeft = Math.max(1, Math.ceil(daysLeft / 30.4))
  const remaining = Math.max(0, goal.target - saved)
  return { saved, pct, remaining, daysLeft, monthsLeft, perMonth: remaining / monthsLeft, done: remaining <= 0, late: daysLeft < 0 && remaining > 0 }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Reads "by June 2027", "by 2027-03-01", "by March", "in 6 months" into a date. */
export function readByDate(text: string, today = todayISO()): string | undefined {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/)
  if (iso) return iso[1]
  const inM = text.match(/\bin\s+(\d+)\s+months?\b/i)
  if (inM) {
    const d = new Date(today + 'T12:00:00')
    d.setMonth(d.getMonth() + Number(inM[1]))
    return d.toISOString().slice(0, 10)
  }
  const named = text.match(/\b(?:by|before|for)\s+(?:end of\s+)?([a-z]{3,9})\.?\s*(\d{4})?\b/i)
  if (named) {
    const mi = MONTHS.indexOf(named[1].slice(0, 3).toLowerCase())
    if (mi >= 0) {
      let y = named[2] ? Number(named[2]) : Number(today.slice(0, 4))
      if (!named[2] && mi < Number(today.slice(5, 7)) - 1) y += 1
      const last = new Date(y, mi + 1, 0).getDate()
      return `${y}-${String(mi + 1).padStart(2, '0')}-${String(last).padStart(2, '0')}`
    }
  }
  const year = text.match(/\bby\s+(\d{4})\b/)
  if (year) return `${year[1]}-12-31`
  return undefined
}

/**
 * Finds limits and goals written in plain words, e.g. in a bucket's note:
 *   "Food 150k a month", "limit dining to ₦50,000/month", "cap transport at 30k monthly"
 *   "goal: new laptop 1.2m by June 2027", "save 500k for a car by March"
 * Amounts in another currency are converted to the main one.
 */
export function readLimitsAndGoals(text: string, main: string, rates: Record<string, number>, today = todayISO()) {
  const limits: { category: string; amount: number }[] = []
  const goals: { name: string; target: number; date: string }[] = []
  const toMain = (s: string) => {
    const m = parseMoney(s, main)
    if (!m) return undefined
    return m.currency && m.currency !== main ? convert(m.amount, m.currency, main, rates).amount : m.amount
  }
  for (const raw of text.split(/(?<=[.!?])\s+|\n+|;/)) {
    const s = raw.trim()
    if (!s) continue
    const goal = s.match(/\b(?:goal|save(?: up)?|saving)\b\s*:?\s*(?:for\s+)?(.*)$/i)
    if (goal && /\bby\b|\bin\s+\d+\s+months?\b|\bbefore\b/i.test(s)) {
      const date = readByDate(s, today)
      const target = toMain(goal[1])
      const name = goal[1]
        .replace(/(₦|£|€|\$|ngn|usd|eur|gbp)?\s?\d[\d,.]*\s?(k|m|bn)?\b\s*(naira|dollars?|pounds?|euros?)?/i, ' ')
        .replace(/\b(by|before|in)\b.*$/i, '')
        .replace(/\b(for|a|an|the|of)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      if (date && target && target > 0) goals.push({ name: name ? name[0].toUpperCase() + name.slice(1) : 'Savings goal', target, date })
      continue
    }
    if (!/(\/\s*m(?:o|onth)?\b|a month|per month|monthly|each month|every month|\blimit\b|\bcap\b|\bmax\b)/i.test(s)) continue
    const cat = LIMIT_CATEGORIES.find((c) => new RegExp(`\\b${c.replace(/[&]/g, '\\&')}\\b`, 'i').test(s))
    const amount = toMain(s)
    if (cat && amount && amount > 0) limits.push({ category: cat, amount })
  }
  return { limits, goals }
}

/** Accounts and buckets a goal can follow, for pickers. */
export function goalTargets(plan: Plan | null, accounts: Account[]) {
  return [
    ...(plan?.buckets.map((b) => ({ value: `b:${b.id}`, label: `${b.name} bucket` })) ?? []),
    ...accounts.filter((a) => !a.archived).map((a) => ({ value: `a:${a.id}`, label: a.name })),
  ]
}
