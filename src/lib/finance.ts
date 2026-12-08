import { bankOfAccount } from './banks'
import type { Account, Loan, Plan, Settlement, Transaction } from './types'
import { addDays, monthKey, todayISO } from './format'

export interface Ledger {
  accounts: Account[]
  transactions: Transaction[]
  loans: Loan[]
  settlements: Settlement[]
}

const EPS = 0.005

export const outstanding = (l: Loan) => Math.max(0, +(l.amount - l.repaid).toFixed(2))
export const openLoans = (loans: Loan[]) => loans.filter((l) => l.status === 'open' && outstanding(l) > EPS)
/**
 * A loan waits on Balance until someone marks money sent against it. Until then it is a to-do
 * and leaves balances alone; from the first Mark sent it counts, along with the repayment.
 */
export const loanApplied = (l: Loan) => l.status === 'balanced' || l.repaid > EPS

/** Balance of one account as of a date (inclusive). */
export function balanceOf(ledger: Ledger, accountId: string, asOf = '9999-12-31'): number {
  const acc = ledger.accounts.find((a) => a.id === accountId)
  if (!acc) return 0
  let b = acc.openingBalance
  for (const t of ledger.transactions) if (t.accountId === accountId && t.date <= asOf) b += t.amount
  for (const l of ledger.loans) {
    if (l.date > asOf || !loanApplied(l)) continue
    if (l.lenderId === accountId) b -= l.amount
    if (l.borrowerId === accountId && l.mode === 'transfer') b += l.amount
  }
  for (const s of ledger.settlements) {
    if (s.date > asOf) continue
    if (s.fromId === accountId) b -= s.amount
    if (s.toId === accountId) b += s.amount
  }
  return +b.toFixed(2)
}

export function balances(ledger: Ledger, asOf?: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const a of ledger.accounts) out[a.id] = balanceOf(ledger, a.id, asOf)
  return out
}

export function netWorth(ledger: Ledger, asOf?: string) {
  const b = balances(ledger, asOf)
  return +Object.values(b).reduce((s, v) => s + v, 0).toFixed(2)
}

/** Per-account position from open loans: positive = others owe this account. */
export function loanPositions(ledger: Ledger): Record<string, number> {
  const pos: Record<string, number> = Object.fromEntries(ledger.accounts.map((a) => [a.id, 0]))
  for (const l of openLoans(ledger.loans)) {
    const o = outstanding(l)
    pos[l.lenderId] = (pos[l.lenderId] ?? 0) + o
    pos[l.borrowerId] = (pos[l.borrowerId] ?? 0) - o
  }
  return pos
}

export interface TransferSuggestion {
  fromId: string
  toId: string
  amount: number
  /** Open loans this transfer clears (pairwise mode). */
  loanIds: string[]
}

/** One transfer per pair of accounts, netting loans in both directions. Easy to trace. */
export function pairwiseTransfers(loans: Loan[]): TransferSuggestion[] {
  const pairs = new Map<string, { a: string; b: string; net: number; loanIds: string[] }>()
  for (const l of openLoans(loans)) {
    const [a, b] = [l.lenderId, l.borrowerId].sort()
    const key = `${a}|${b}`
    const p = pairs.get(key) ?? { a, b, net: 0, loanIds: [] }
    // net > 0 means b owes a
    p.net += l.lenderId === a ? outstanding(l) : -outstanding(l)
    p.loanIds.push(l.id)
    pairs.set(key, p)
  }
  const out: TransferSuggestion[] = []
  for (const p of pairs.values()) {
    if (Math.abs(p.net) < EPS) {
      out.push({ fromId: p.b, toId: p.a, amount: 0, loanIds: p.loanIds })
      continue
    }
    out.push(
      p.net > 0
        ? { fromId: p.b, toId: p.a, amount: +p.net.toFixed(2), loanIds: p.loanIds }
        : { fromId: p.a, toId: p.b, amount: +(-p.net).toFixed(2), loanIds: p.loanIds },
    )
  }
  return out.sort((x, y) => y.amount - x.amount)
}

/** Fewest transfers that square every account (debt simplification). */
export function simplifiedTransfers(ledger: Ledger): TransferSuggestion[] {
  const pos = loanPositions(ledger)
  const creditors = Object.entries(pos).filter(([, v]) => v > EPS).map(([id, v]) => ({ id, v }))
  const debtors = Object.entries(pos).filter(([, v]) => v < -EPS).map(([id, v]) => ({ id, v: -v }))
  creditors.sort((a, b) => b.v - a.v)
  debtors.sort((a, b) => b.v - a.v)
  const out: TransferSuggestion[] = []
  let i = 0
  let j = 0
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i].v, creditors[j].v)
    out.push({ fromId: debtors[i].id, toId: creditors[j].id, amount: +amt.toFixed(2), loanIds: [] })
    debtors[i].v -= amt
    creditors[j].v -= amt
    if (debtors[i].v < EPS) i++
    if (creditors[j].v < EPS) j++
  }
  return out
}

/**
 * Apply a repayment from -> to. Loans in the opposite direction offset first; if the amount
 * covers the net, every open loan between the pair is closed. Otherwise it pays down the
 * oldest loans where `from` is the borrower.
 */
export function applySettlement(loans: Loan[], fromId: string, toId: string, amount: number, date = todayISO()) {
  const between = openLoans(loans).filter(
    (l) => (l.borrowerId === fromId && l.lenderId === toId) || (l.borrowerId === toId && l.lenderId === fromId),
  )
  const net = between.reduce((s, l) => s + (l.borrowerId === fromId ? outstanding(l) : -outstanding(l)), 0)
  const touched: string[] = []
  let next: Loan[]
  if (amount + EPS >= net && between.length) {
    const ids = new Set(between.map((l) => l.id))
    next = loans.map((l) => (ids.has(l.id) ? { ...l, repaid: l.amount, status: 'balanced' as const, balancedAt: date } : l))
    touched.push(...ids)
  } else {
    let left = amount
    const owed = between.filter((l) => l.borrowerId === fromId).sort((a, b) => a.date.localeCompare(b.date))
    const pay = new Map<string, number>()
    for (const l of owed) {
      if (left <= EPS) break
      const p = Math.min(left, outstanding(l))
      pay.set(l.id, p)
      left -= p
    }
    next = loans.map((l) => {
      const p = pay.get(l.id)
      if (!p) return l
      const repaid = +(l.repaid + p).toFixed(2)
      const done = l.amount - repaid < EPS
      return { ...l, repaid, status: done ? ('balanced' as const) : l.status, balancedAt: done ? date : l.balancedAt }
    })
    touched.push(...pay.keys())
  }
  return { loans: next, loanIds: touched }
}

/** Monthly totals used across charts. */
export function monthlyCashflow(ledger: Ledger, months = 6) {
  const keys: string[] = []
  const d = new Date()
  for (let i = months - 1; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 15)
    keys.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`)
  }
  return keys.map((key) => {
    let income = 0
    let spending = 0
    for (const t of ledger.transactions) {
      if (monthKey(t.date) !== key || t.kind === 'transfer') continue
      if (t.amount > 0) income += t.amount
      else spending += -t.amount
    }
    return { key, income: +income.toFixed(2), spending: +spending.toFixed(2) }
  })
}

export function spendingByCategory(ledger: Ledger, month = monthKey(todayISO())) {
  const m = new Map<string, number>()
  for (const t of ledger.transactions) {
    if (t.amount >= 0 || t.kind === 'transfer' || monthKey(t.date) !== month) continue
    m.set(t.category, (m.get(t.category) ?? 0) + -t.amount)
  }
  return [...m.entries()].map(([category, total]) => ({ category, total: +total.toFixed(2) })).sort((a, b) => b.total - a.total)
}

export function netWorthSeries(ledger: Ledger, days = 120, step = 3) {
  const end = todayISO()
  const out: { date: string; total: number }[] = []
  for (let i = days; i >= 0; i -= step) {
    const date = addDays(end, -i)
    out.push({ date, total: netWorth(ledger, date) })
  }
  if (out[out.length - 1]?.date !== end) out.push({ date: end, total: netWorth(ledger, end) })
  return out
}

/** Find an account from loose text: name, institution, alias or id. */
export function findAccount(accounts: Account[], text: string | undefined | null, plan?: Plan | null): Account | undefined {
  if (!text) return undefined
  const q = text.trim().toLowerCase()
  if (!q) return undefined
  const live = accounts.filter((a) => !a.archived)
  // "Rewards (Harbor)": the bank in brackets names the account.
  const inner = q.match(/\(([^)]+)\)\s*$/)
  if (inner) {
    const hit = findAccount(accounts, inner[1], plan)
    if (hit) return hit
  }
  // A bucket name on its own means the bucket's main account.
  const bucket = plan?.buckets.find((b) => b.name.toLowerCase() === q && b.accountIds.length)
  if (bucket) {
    const main = live.find((a) => a.id === bucket.accountIds[0])
    if (main) return main
  }
  return (
    live.find((a) => a.id === text) ??
    live.find((a) => a.name.toLowerCase() === q) ??
    live.find((a) => a.aliases.some((al) => al.toLowerCase() === q)) ??
    live.find((a) => a.name.toLowerCase().includes(q) || q.includes(a.name.toLowerCase())) ??
    live.find((a) => a.institution.toLowerCase() === q) ??
    live.find((a) => a.last4 === q.replace(/\D/g, '') && q.replace(/\D/g, '').length === 4) ??
    live.find((a) => bankOfAccount(a)?.name.toLowerCase() === q)
  )
}

/** Spending per day of a month (index 0 = day 1), ignoring transfers and income. */
export function dailySpending(ledger: Ledger, month = monthKey(todayISO())): number[] {
  const [y, m] = month.split('-').map(Number)
  const days = new Date(y, m, 0).getDate()
  const out = new Array<number>(days).fill(0)
  for (const t of ledger.transactions) {
    if (t.amount >= 0 || t.kind === 'transfer' || monthKey(t.date) !== month) continue
    const d = Number(t.date.slice(8, 10))
    out[d - 1] = +(out[d - 1] + -t.amount).toFixed(2)
  }
  return out
}

/**
 * Running total of spending through this month, next to last month's running total.
 * `current` stops at today so the chart shows where the month stands.
 */
export function cumulativeSpending(ledger: Ledger, today = todayISO()) {
  const month = monthKey(today)
  const [y, m] = month.split('-').map(Number)
  const prev = new Date(y, m - 2, 15)
  const prevKey = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`
  const cur = dailySpending(ledger, month)
  const last = dailySpending(ledger, prevKey)
  const day = Number(today.slice(8, 10))
  const len = Math.max(cur.length, last.length)
  let a = 0
  let b = 0
  const out: { day: number; current?: number; previous?: number }[] = []
  for (let i = 0; i < len; i++) {
    if (i < last.length) b += last[i]
    if (i < cur.length) a += cur[i]
    out.push({ day: i + 1, current: i < day ? +a.toFixed(2) : undefined, previous: i < last.length ? +b.toFixed(2) : undefined })
  }
  return { data: out, prevKey }
}

/**
 * Money flow for the last `months` months: income sources → accounts → spending
 * categories. Transfers are left out. Spending categories past `topCats` fold
 * into "Everything else".
 */
export function moneyFlow(ledger: Ledger, months = 6, topCats = 6) {
  const d = new Date()
  const m0 = new Date(d.getFullYear(), d.getMonth() - (months - 1), 15)
  const from = `${m0.getFullYear()}-${String(m0.getMonth() + 1).padStart(2, '0')}-01`
  const txs = ledger.transactions.filter((t) => t.kind !== 'transfer' && t.date >= from)
  const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v)
  const income = new Map<string, number>() // `${source}|${account}`
  const spend = new Map<string, number>() // `${account}|${category}`
  const catTotals = new Map<string, number>()
  for (const t of txs) {
    if (t.amount > 0) add(income, `${t.category || 'Income'}|${t.accountId}`, t.amount)
    else if (t.amount < 0) {
      add(spend, `${t.accountId}|${t.category}`, -t.amount)
      add(catTotals, t.category, -t.amount)
    }
  }
  const keep = new Set([...catTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, topCats).map(([c]) => c))
  const spendFolded = new Map<string, number>()
  for (const [k, v] of spend) {
    const [acc, cat] = k.split('|')
    add(spendFolded, `${acc}|${keep.has(cat) ? cat : 'Everything else'}`, v)
  }
  const links: { source: string; target: string; value: number }[] = []
  for (const [k, v] of income) {
    const [src, acc] = k.split('|')
    links.push({ source: `in:${src}`, target: `acc:${acc}`, value: +v.toFixed(2) })
  }
  for (const [k, v] of spendFolded) {
    const [acc, cat] = k.split('|')
    links.push({ source: `acc:${acc}`, target: `cat:${cat}`, value: +v.toFixed(2) })
  }
  return links
}

/**
 * Average spending per weekday (Monday first) over the last `weeks` full weeks
 * up to today. Transfers are left out. Each entry also carries how many of
 * those days had any spending at all.
 */
export function weekdaySpending(ledger: Ledger, weeks = 12, today = todayISO()) {
  const start = addDays(today, -(weeks * 7 - 1))
  const sums = new Array<number>(7).fill(0)
  const daysSeen = new Array<number>(7).fill(0)
  const active = new Array<number>(7).fill(0)
  const byDate = new Map<string, number>()
  for (const t of ledger.transactions) {
    if (t.amount >= 0 || t.kind === 'transfer' || t.date < start || t.date > today) continue
    byDate.set(t.date, (byDate.get(t.date) ?? 0) - t.amount)
  }
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(start, i)
    const wd = (new Date(d + 'T12:00:00').getDay() + 6) % 7
    const v = byDate.get(d) ?? 0
    sums[wd] += v
    daysSeen[wd] += 1
    if (v > 0) active[wd] += 1
  }
  return sums.map((s, i) => ({ weekday: i, average: daysSeen[i] ? +(s / daysSeen[i]).toFixed(2) : 0, total: +s.toFixed(2), activeDays: active[i], days: daysSeen[i] }))
}
