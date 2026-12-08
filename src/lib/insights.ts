import type { Account, Bill, Goal, Limit, Loan, Plan, Transaction } from './types'
import { addDays, daysBetween, monthKey, todayISO } from './format'
import { dueWithin, nextDue, payeeKey, stepDate, detectRecurring } from './bills'
import { goalStatus, limitStatus } from './goals'

/**
 * Kash's proactive read of the numbers: a weekly digest, unusual spending, and a 30-day cash
 * forecast. All worked out on the device from the ledger, bills and plan, so Kash Local
 * (offline, no model) can show them; a connected model gets the same facts as a tool.
 */

type Tx = Pick<Transaction, 'date' | 'amount' | 'category' | 'kind' | 'description' | 'accountId'>
const isSpend = (t: Tx) => t.amount < 0 && t.kind !== 'transfer'
const isIncome = (t: Tx) => t.amount > 0 && t.kind === 'income'
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

export interface UnusualSpend {
  category: string
  thisMonth: number
  usual: number
  /** Percent above the usual pace for this point in the month. */
  change: number
}

/**
 * Categories running well above their usual pace: this month so far vs the average of the
 * previous three months up to the same day. Needs a real gap (30%+) and a real amount.
 */
export function unusualSpending(txns: Tx[], today = todayISO(), minChange = 30): UnusualSpend[] {
  const day = Number(today.slice(8, 10))
  const month = monthKey(today)
  const prev = [1, 2, 3].map((k) => {
    const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - k, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
  const by = new Map<string, { now: number; before: number[] }>()
  for (const t of txns) {
    if (!isSpend(t)) continue
    const mk = monthKey(t.date)
    if (Number(t.date.slice(8, 10)) > day) continue
    const g = by.get(t.category) ?? { now: 0, before: [0, 0, 0] }
    if (mk === month) g.now -= t.amount
    const i = prev.indexOf(mk)
    if (i >= 0) g.before[i] -= t.amount
    by.set(t.category, g)
  }
  const total = sum([...by.values()].map((g) => sum(g.before) / 3))
  const out: UnusualSpend[] = []
  for (const [category, g] of by) {
    const usual = sum(g.before) / 3
    if (usual <= 0 || g.now <= 0) continue
    const change = ((g.now - usual) / usual) * 100
    if (change >= minChange && g.now - usual >= Math.max(10, total * 0.03)) out.push({ category, thisMonth: g.now, usual, change })
  }
  return out.sort((a, b) => b.change - a.change)
}

export interface ForecastPoint { date: string; balance: number }

/**
 * Cash over the next `days`: today's spendable balance, plus income that repeats (projected a
 * month on from when it last came), minus bills on their due dates and the usual daily spend.
 */
export function cashForecast(
  s: { accounts: Account[]; transactions: Tx[]; bills: Bill[] },
  balance: Record<string, number>,
  today = todayISO(),
  days = 30,
) {
  const spendable = s.accounts.filter((a) => !a.archived && ['checking', 'wallet', 'cash', 'savings'].includes(a.kind))
  const start = sum(spendable.map((a) => balance[a.id] ?? 0))
  const ids = new Set(spendable.map((a) => a.id))
  const end = addDays(today, days)

  // Bills, plus repeats Kash spotted but nobody added yet, so a new user still gets a fair picture.
  const known = new Set(s.bills.map((b) => b.key ?? payeeKey(b.name)))
  const spotted = detectRecurring(s.transactions, [], today).filter((x) => !known.has(x.key))
  const fixed: { date: string; amount: number }[] = []
  for (const b of [...s.bills, ...spotted.map((x) => ({ nextDate: x.nextDate, cadence: x.cadence, amount: x.amount }))]) {
    let d = nextDue(b as Pick<Bill, 'nextDate' | 'cadence'>, addDays(today, 1))
    for (let i = 0; d <= end && i < 60; i++) {
      fixed.push({ date: d, amount: -b.amount })
      d = stepDate(d, b.cadence)
    }
  }
  const fixedKeys = new Set([...known, ...spotted.map((x) => x.key)])

  // Income that came in the last 35 days into a spendable account, a month on.
  const incomes = s.transactions.filter((t) => isIncome(t) && ids.has(t.accountId) && daysBetween(t.date, today) <= 35 && daysBetween(t.date, today) >= 0)
  const income = incomes.map((t) => ({ date: stepDate(t.date, 'monthly'), amount: t.amount })).filter((x) => x.date > today && x.date <= end)

  // Everyday spending: the last 60 days, leaving out bills.
  const recent = s.transactions.filter((t) => isSpend(t) && !fixedKeys.has(payeeKey(t.description)) && daysBetween(t.date, today) < 60 && daysBetween(t.date, today) >= 0)
  const daily = -sum(recent.map((t) => t.amount)) / 60

  const points: ForecastPoint[] = [{ date: today, balance: start }]
  let bal = start
  let low = { date: today, balance: start }
  for (let i = 1; i <= days; i++) {
    const d = addDays(today, i)
    bal += sum(income.filter((x) => x.date === d).map((x) => x.amount)) + sum(fixed.filter((x) => x.date === d).map((x) => x.amount)) - daily
    points.push({ date: d, balance: bal })
    if (bal < low.balance) low = { date: d, balance: bal }
  }
  return {
    start,
    end: bal,
    low,
    points,
    incomeIn: sum(income.map((x) => x.amount)),
    billsOut: -sum(fixed.map((x) => x.amount)),
    dailySpend: daily,
  }
}

export interface DigestItem {
  key: string
  tone: 'good' | 'warn' | 'bad' | ''
  text: string
}

/** This week in a few lines: spending vs usual, income, top category, what's due, limits and goals. */
export function weeklyDigest(
  s: { accounts: Account[]; transactions: Tx[]; bills: Bill[]; loans: Loan[]; limits: Limit[]; goals: Goal[]; plan: Plan | null },
  balance: Record<string, number>,
  fmt: (n: number) => string,
  today = todayISO(),
): DigestItem[] {
  const weekStart = addDays(today, -6)
  const inWeek = (t: Tx) => t.date >= weekStart && t.date <= today
  const spent = -sum(s.transactions.filter((t) => isSpend(t) && inWeek(t)).map((t) => t.amount))
  // Usual week: the 8 weeks before this one.
  const before = s.transactions.filter((t) => isSpend(t) && t.date < weekStart && t.date >= addDays(weekStart, -56))
  const usual = -sum(before.map((t) => t.amount)) / 8
  const items: DigestItem[] = []
  if (spent > 0 || usual > 0) {
    const change = usual > 0 ? ((spent - usual) / usual) * 100 : 0
    items.push({
      key: 'spent',
      tone: change > 20 ? 'warn' : change < -10 ? 'good' : '',
      text: usual > 0 && Math.abs(change) >= 5
        ? `You spent ${fmt(spent)} this week, ${Math.abs(Math.round(change))}% ${change > 0 ? 'more' : 'less'} than a usual week.`
        : `You spent ${fmt(spent)} this week, about as usual.`,
    })
  }
  const income = sum(s.transactions.filter((t) => isIncome(t) && inWeek(t)).map((t) => t.amount))
  if (income > 0) items.push({ key: 'income', tone: 'good', text: `${fmt(income)} came in.` })
  const cats = new Map<string, number>()
  for (const t of s.transactions) if (isSpend(t) && inWeek(t)) cats.set(t.category, (cats.get(t.category) ?? 0) - t.amount)
  const top = [...cats].sort((a, b) => b[1] - a[1])[0]
  if (top && spent > 0) items.push({ key: 'top', tone: '', text: `Most went on ${top[0]} (${fmt(top[1])}).` })
  for (const u of unusualSpending(s.transactions, today).slice(0, 2)) {
    items.push({ key: `unusual-${u.category}`, tone: 'warn', text: `${u.category} is up ${Math.round(u.change)}% on your usual for this point in the month.` })
  }
  const due = dueWithin(s.bills, 7, today)
  if (due.length) items.push({ key: 'bills', tone: '', text: `${due.length} bill${due.length === 1 ? '' : 's'} due in the next 7 days: ${fmt(sum(due.map((d) => d.bill.amount)))}.` })
  for (const l of s.limits) {
    const st = limitStatus(l, s.transactions as Transaction[], s.plan, today)
    if (st.level !== 'ok') items.push({ key: `limit-${l.id}`, tone: st.level === 'over' ? 'bad' : 'warn', text: st.level === 'over' ? `${l.category} is over its limit by ${fmt(-st.left)}.` : `${l.category} is at ${Math.round(st.pct)}% of its limit.` })
  }
  for (const g of s.goals) {
    const st = goalStatus(g, balance, s.plan, today)
    if (!st.done) items.push({ key: `goal-${g.id}`, tone: '', text: `${g.name}: ${Math.round(st.pct)}% there. ${fmt(st.perMonth)} a month gets you there on time.` })
  }
  const closed = s.loans.filter((l) => l.balancedAt && l.balancedAt >= weekStart).length
  const opened = s.loans.filter((l) => l.date >= weekStart).length
  if (opened || closed) items.push({ key: 'loans', tone: closed >= opened ? 'good' : '', text: `${opened} new loan${opened === 1 ? '' : 's'} between accounts, ${closed} paid back.` })
  return items
}
