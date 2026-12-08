import type { Account, Bucket, Income, Loan, Plan, Share, Transaction } from './types'
import { addDays, monthKey, todayISO, uid } from './format'
import { balanceOf, outstanding, type Ledger } from './finance'

/**
 * Percentage plans: every income is split into buckets (Essentials 20%, Growth 50%…),
 * each share is sent to the bucket's account, and loans between accounts are netted
 * against those sends so one transfer squares both.
 */

const r2 = (n: number) => Math.round(n * 100) / 100
const EPS = 0.005

export type BucketDraft = Omit<Bucket, 'id' | 'accountIds'> & { accountIds?: string[]; reason?: string }

export interface PlanPreset {
  id: string
  name: string
  blurb: string
  buckets: BucketDraft[]
}

export const PRESETS: PlanPreset[] = [
  {
    id: '50-30-20',
    name: '50 / 30 / 20',
    blurb: 'The classic: half to needs, a third to wants, a fifth saved.',
    buckets: [
      { name: 'Needs', percent: 50, purpose: 'Bills and the basics', usedFor: ['rent', 'food', 'transport', 'utilities', 'health'] },
      { name: 'Wants', percent: 30, purpose: 'Life you enjoy', usedFor: ['eating out', 'shopping', 'trips', 'gifts'] },
      { name: 'Savings', percent: 20, purpose: 'Safety and the future', usedFor: ['emergency fund', 'investing', 'debt'], floorMonths: 3 },
    ],
  },
  {
    id: 'growth-first',
    name: 'Growth first · 50 / 20 / 15 / 15',
    blurb: 'Build wealth hard while the basics stay covered and a buffer grows.',
    buckets: [
      { name: 'Growth', percent: 50, purpose: 'Things that grow money or skills', usedFor: ['investments', 'stocks', 'crypto', 'property', 'courses'], split: [{ label: 'Active', percent: 50 }, { label: 'Pending', percent: 50 }] },
      { name: 'Essentials', percent: 20, purpose: 'Running costs of life', usedFor: ['rent', 'food', 'transport', 'health', 'internet', 'family', 'tax'] },
      { name: 'Stability', percent: 15, purpose: 'Emergency fund', usedFor: ['emergencies'], floorMonths: 6 },
      { name: 'Rewards', percent: 15, purpose: 'Joy and generosity', usedFor: ['trips', 'gifts', 'dates', 'charity', 'small loans'] },
    ],
  },
  {
    id: '70-20-10',
    name: '70 / 20 / 10',
    blurb: 'Simple and steady: live on most, save some, give or clear debt with the rest.',
    buckets: [
      { name: 'Living', percent: 70, purpose: 'Everything day to day', usedFor: ['rent', 'food', 'transport', 'fun'] },
      { name: 'Saving', percent: 20, purpose: 'Buffer and investing', usedFor: ['emergency fund', 'investing'], floorMonths: 3 },
      { name: 'Giving & debt', percent: 10, purpose: 'Giving back or paying debt down', usedFor: ['charity', 'debt'] },
    ],
  },
]

export function makePlan(name: string, drafts: BucketDraft[]): Plan {
  return {
    id: uid('plan'),
    name,
    createdAt: todayISO(),
    buckets: drafts.map((d) => ({
      id: uid('b'),
      name: d.name,
      percent: d.percent,
      purpose: d.purpose,
      usedFor: d.usedFor,
      accountIds: d.accountIds ?? [],
      floorMonths: d.floorMonths,
      split: d.split,
      target: d.target,
      notes: d.notes,
    })),
  }
}

export const planTotal = (p: Pick<Plan, 'buckets'>) => r2(p.buckets.reduce((x, b) => x + (Number(b.percent) || 0), 0))

export const bucketOfAccount = (plan: Plan | null, accountId: string) => plan?.buckets.find((b) => b.accountIds.includes(accountId))

/** Colour of a bucket: its place in the plan, matching the Plan page. */
export const bucketColor = (plan: Plan, bucketId: string) => `var(--series-${(Math.max(0, plan.buckets.findIndex((b) => b.id === bucketId)) % 6) + 1})`

/** "Rewards (Harbor)" when grouping by plan, otherwise just the account name. */
export function accountLabel(plan: Plan | null, account: Account | undefined, byPlan = true) {
  if (!account) return 'Unknown'
  const b = byPlan ? bucketOfAccount(plan, account.id) : undefined
  return b ? `${b.name} (${account.name})` : account.name
}

// ── Sorting accounts into buckets ──────────────────────────────────────────────
// Each pair: what a bucket is called or used for → words that point an account at it.
const HINTS: [RegExp, RegExp][] = [
  [/grow|invest|wealth|future|build|asset/, /invest|brokerage|stock|crypto|etf|fund|pension|retire|bond|shares/g],
  [/stab|safe|emergenc|buffer|secur|reserve|rainy/, /emergenc|saving|reserve|rainy|buffer|safety|high-yield/g],
  [/reward|\bfun\b|joy|want|treat|play|lifestyle|gift|enjoy/, /travel|goal|\bfun\b|gift|treat|holiday|vacation|shopping|entertain|hobb|trip/g],
  [/essential|need|living|bill|run|everyday|spend/, /bill|rent|grocer|everyday|checking|current|utilit|transport|spend|cash|wallet|food/g],
  [/debt|payoff|\bowe/, /credit|loan|debt|card/g],
]

const textOfAccount = (a: Account) => [a.name, a.institution, a.purpose, a.kind, ...a.categories].join(' ').toLowerCase()
const textOfBucket = (b: Pick<Bucket, 'name' | 'purpose' | 'usedFor'>) => [b.name, b.purpose, ...b.usedFor].join(' ').toLowerCase()

/** A bucket draft with floor, split, target and "used for" taken from its note. */
export function applyNotes<D extends BucketDraft>(d: D): D {
  if (!d.notes?.trim()) return d
  const n = readBucketNotes(d.notes)
  return { ...d, purpose: n.purpose || d.purpose, usedFor: n.usedFor.length ? n.usedFor : [], floorMonths: n.floorMonths, split: n.split, target: n.target }
}

/** The bucket an account most likely belongs to, from its name, type, purpose and what it pays for. */
export function guessBucket<B extends Pick<Bucket, 'name' | 'purpose' | 'usedFor' | 'percent'>>(buckets: B[], account: Account): B | undefined {
  if (!buckets.length) return undefined
  const at = textOfAccount(account)
  let best: { b: B; score: number } | undefined
  for (const b of buckets) {
    const bt = textOfBucket(b)
    let score = 0
    for (const [bucketRe, accRe] of HINTS) if (bucketRe.test(bt)) score += new Set(at.match(accRe) ?? []).size * 2
    for (const tag of [...b.usedFor, b.name]) if (tag && at.includes(tag.toLowerCase())) score += 1
    if (!best || score > best.score || (score === best.score && b.percent > best.b.percent)) best = { b, score }
  }
  // Nothing matched at all: everyday money is the safest home.
  if (best && best.score === 0) return buckets.find((b) => HINTS[3][0].test(textOfBucket(b))) ?? best.b
  return best?.b
}

/**
 * Every live account in exactly one bucket: the first bucket that lists it keeps it, and any
 * account no bucket lists goes to its best-guess bucket.
 */
export function autoAssign<B extends Pick<Bucket, 'name' | 'purpose' | 'usedFor' | 'percent'> & { accountIds?: string[] }>(buckets: B[], accounts: Account[]): B[] {
  const live = accounts.filter((a) => !a.archived)
  const seen = new Set<string>()
  const out = buckets.map((b) => {
    const ids = (b.accountIds ?? []).filter((id) => !seen.has(id) && live.some((a) => a.id === id))
    ids.forEach((id) => seen.add(id))
    return { ...b, accountIds: ids }
  })
  for (const a of live) {
    if (seen.has(a.id)) continue
    const g = guessBucket(out, a)
    if (g) g.accountIds = [...g.accountIds, a.id]
  }
  return out
}

export interface BucketSummary {
  bucket: Bucket
  color: string
  accounts: Account[]
  /** This month: the bucket's share of income logged this month. */
  thisMonth: number
  /** Of this month's share, how much is already in place (sent or kept). */
  placed: number
  toSend: number
  /** Total: the balance of all the bucket's accounts right now. */
  total: number
}

/** "This month" and "Total" for every bucket. */
export function bucketSummary(plan: Plan, accounts: Account[], bal: Record<string, number>, incomes: Income[], month = monthKey(todayISO())): BucketSummary[] {
  const period = bucketPeriod(plan, incomes, month)
  return groupAccounts(plan, accounts.filter((a) => !a.archived), bal)
    .filter((g): g is AccountGroup & { bucket: Bucket } => !!g.bucket)
    .map((g) => {
      const p = period.find((x) => x.bucket.id === g.bucket.id)!
      return { bucket: g.bucket, color: g.color, accounts: g.accounts, thisMonth: p.share, placed: p.done, toSend: p.toSend, total: g.total }
    })
}

/**
 * Loan paybacks still to send once open income shares are counted: a share that nets a loan
 * between the same two accounts already squares it, so it isn't listed twice.
 */
export function pendingPaybacks<T extends { fromId: string; toId: string; amount: number }>(transfers: T[], incomes: Income[], loans: Loan[]): T[] {
  const covered = new Map<string, number>()
  for (const { income, share } of openShares(incomes)) {
    const adv = adviseAll(incomes, loans).get(shareKey(income.id, share.bucketId))
    if (!adv || !adv.netted) continue
    // netted > 0: the bucket's account owes the receiving one; < 0: the other way round.
    const [from, to] = adv.netted > 0 ? [share.toAccountId, income.accountId] : [income.accountId, share.toAccountId]
    covered.set(`${from}|${to}`, (covered.get(`${from}|${to}`) ?? 0) + Math.abs(adv.netted))
  }
  return transfers
    .map((t) => ({ ...t, amount: r2(t.amount - (covered.get(`${t.fromId}|${t.toId}`) ?? 0)) }))
    .filter((t) => t.amount > 0.005)
}

export interface AccountGroup {
  id: string
  name: string
  color: string
  bucket?: Bucket
  accounts: Account[]
  total: number
}

/**
 * Accounts gathered under the plan's buckets, in plan order. An account belongs to the first
 * bucket that lists it; accounts in no bucket fall under "Unassigned" at the end.
 */
export function groupAccounts(plan: Plan, accounts: Account[], bal: Record<string, number>): AccountGroup[] {
  const seen = new Set<string>()
  const groups: AccountGroup[] = plan.buckets.map((b) => {
    const accs = b.accountIds.map((id) => accounts.find((a) => a.id === id)).filter((a): a is Account => !!a && !seen.has(a.id))
    accs.forEach((a) => seen.add(a.id))
    return { id: b.id, name: b.name, color: bucketColor(plan, b.id), bucket: b, accounts: accs, total: r2(accs.reduce((x, a) => x + (bal[a.id] ?? 0), 0)) }
  })
  const rest = accounts.filter((a) => !seen.has(a.id))
  if (rest.length) groups.push({ id: 'unassigned', name: 'Unassigned', color: 'var(--ink-3)', accounts: rest, total: r2(rest.reduce((x, a) => x + (bal[a.id] ?? 0), 0)) })
  return groups
}

/** How much `debtor` owes `creditor` across open loans, net of what flows the other way. */
export function owedBetween(loans: Loan[], debtorId: string, creditorId: string) {
  let v = 0
  for (const l of loans) {
    if (l.status !== 'open') continue
    if (l.borrowerId === debtorId && l.lenderId === creditorId) v += outstanding(l)
    if (l.borrowerId === creditorId && l.lenderId === debtorId) v -= outstanding(l)
  }
  return r2(v)
}

/**
 * Split an income by the plan. Shares for buckets that already live in the receiving
 * account are marked kept; the rest become to-dos. Rounding lands on the largest share
 * so the shares always add up to the income.
 */
export function splitIncome(plan: Plan, amount: number, receivingId: string): Share[] {
  const shares: Share[] = plan.buckets.map((b) => {
    const here = b.accountIds.length === 0 || b.accountIds.includes(receivingId)
    const share = r2((amount * b.percent) / 100)
    return { bucketId: b.id, amount: share, toAccountId: here ? receivingId : b.accountIds[0], status: here ? 'kept' : 'todo', sent: 0 }
  })
  const diff = r2(amount * (planTotal(plan) / 100) - shares.reduce((x, s) => x + s.amount, 0))
  if (diff && shares.length) {
    const big = shares.reduce((a, b) => (b.amount > a.amount ? b : a))
    big.amount = r2(big.amount + diff)
  }
  return shares
}

export interface SendAdvice {
  /** What to actually send now. */
  send: number
  /** Left of this share before netting. */
  remaining: number
  /** Positive: the bucket's account owes the receiving account this much, kept back. Negative: the receiving account owes the bucket, added on. */
  netted: number
}

/** What to send for one share right now, after netting open loans between the two accounts. */
export function sendAdvice(share: Share, receivingId: string, loans: Loan[], used?: Map<string, number>): SendAdvice | null {
  if (share.status === 'sent' || share.status === 'kept' || share.toAccountId === receivingId) return null
  const remaining = r2(Math.max(0, share.amount - share.sent))
  const owedByBucket = owedBetween(loans, share.toAccountId, receivingId) - (used?.get(`${share.toAccountId}|${receivingId}`) ?? 0)
  const netted = owedByBucket > 0 ? Math.min(owedByBucket, remaining) : owedByBucket
  return { remaining, netted: r2(netted), send: r2(Math.max(0, remaining - netted)) }
}

export const shareKey = (incomeId: string, bucketId: string) => `${incomeId}:${bucketId}`

/**
 * Advice for every open share at once. A loan is netted only once: the oldest open share between
 * two accounts uses it up, so two incomes waiting at the same time don't both count the same debt.
 */
export function adviseAll(incomes: Income[], loans: Loan[]): Map<string, SendAdvice> {
  const used = new Map<string, number>()
  const out = new Map<string, SendAdvice>()
  const oldestFirst = [...openShares(incomes)].reverse()
  for (const { income, share } of oldestFirst) {
    const adv = sendAdvice(share, income.accountId, loans, used)
    if (!adv) continue
    out.set(shareKey(income.id, share.bucketId), adv)
    const k = `${share.toAccountId}|${income.accountId}`
    used.set(k, (used.get(k) ?? 0) + adv.netted)
  }
  return out
}

/** Shares still waiting to be sent, newest income first. */
export function openShares(incomes: Income[]) {
  return incomes
    .flatMap((inc, i) => inc.shares.filter((s) => s.status === 'todo' || s.status === 'part').map((s) => ({ income: inc, share: s, i })))
    .sort((a, b) => b.income.date.localeCompare(a.income.date) || b.i - a.i)
    .map(({ income, share }) => ({ income, share }))
}

export interface BucketPeriod {
  bucket: Bucket
  share: number
  done: number
  toSend: number
}

/** Each bucket's share of income in a month, how much is already placed and how much is still to send. */
export function bucketPeriod(plan: Plan, incomes: Income[], month = monthKey(todayISO())): BucketPeriod[] {
  return plan.buckets.map((b) => {
    let share = 0
    let done = 0
    for (const inc of incomes) {
      if (monthKey(inc.date) !== month) continue
      for (const s of inc.shares) {
        if (s.bucketId !== b.id) continue
        share += s.amount
        done += s.status === 'kept' || s.status === 'sent' ? s.amount : s.sent
      }
    }
    return { bucket: b, share: r2(share), done: r2(done), toSend: r2(Math.max(0, share - done)) }
  })
}

const ESSENTIAL = new Set(['Rent', 'Groceries', 'Utilities', 'Transport', 'Health', 'Fees', 'Subscriptions'])

/** Average monthly spend on essentials over the last three months. */
export function essentialsBaseline(transactions: Transaction[], today = todayISO()) {
  const from = addDays(today, -90)
  const total = transactions.filter((t) => t.amount < 0 && t.kind !== 'transfer' && ESSENTIAL.has(t.category) && t.date > from && t.date <= today).reduce((x, t) => x - t.amount, 0)
  return r2(total / 3)
}

export interface FloorStatus {
  need: number
  have: number
  ok: boolean
}

/** For a bucket with a floor, whether its accounts hold enough months of the essentials baseline. */
export function floorStatus(bucket: Bucket, ledger: Ledger, today = todayISO()): FloorStatus | null {
  if (!bucket.floorMonths) return null
  const need = r2(essentialsBaseline(ledger.transactions, today) * bucket.floorMonths)
  const have = r2(bucket.accountIds.reduce((x, id) => x + balanceOf(ledger, id), 0))
  return { need, have, ok: have + EPS >= need }
}

export interface BucketDebt {
  fromBucket: string
  toBucket: string
  /** Everything borrowed between the pair (net). */
  total: number
  /** Still outstanding (net). */
  left: number
  loans: number
}

/**
 * Loans grouped by the buckets of the accounts involved and netted per pair:
 * "Essentials owes Rewards 836.84 (148.15 left)".
 */
export function bucketDebts(plan: Plan, loans: Loan[]): BucketDebt[] {
  const pairs = new Map<string, { a: Bucket; b: Bucket; total: number; left: number; n: number }>()
  for (const l of loans) {
    const owes = bucketOfAccount(plan, l.borrowerId)
    const to = bucketOfAccount(plan, l.lenderId)
    if (!owes || !to || owes.id === to.id) continue
    const [a, b, sign] = owes.id < to.id ? [owes, to, 1] : [to, owes, -1]
    const key = `${a.id}|${b.id}`
    const p = pairs.get(key) ?? { a, b, total: 0, left: 0, n: 0 }
    p.total += sign * l.amount
    p.left += sign * (l.status === 'open' ? outstanding(l) : 0)
    p.n += 1
    pairs.set(key, p)
  }
  return [...pairs.values()]
    .map((p) => {
      const forward = p.total >= 0
      return { fromBucket: forward ? p.a.name : p.b.name, toBucket: forward ? p.b.name : p.a.name, total: r2(Math.abs(p.total)), left: r2(Math.max(0, forward ? p.left : -p.left)), loans: p.n }
    })
    .sort((x, y) => y.left - x.left || y.total - x.total)
}

export type Goal = 'grow' | 'safe' | 'debt'

export interface RecommendInput {
  monthlyIncome: number
  essentials: number
  goal: Goal
  bufferMonths: number
}

const to5 = (n: number) => Math.round(n / 5) * 5
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

/**
 * A starting plan from four answers. Essentials get what they cost plus a little
 * headroom; the goal decides how the rest is shared. Every bucket carries a one-line reason.
 */
export function recommendPlan(input: RecommendInput): BucketDraft[] {
  const income = Math.max(1, input.monthlyIncome)
  const ess = clamp(to5((input.essentials / income) * 100 + 5), 15, 75)
  const rest = 100 - ess
  const months = clamp(Math.round(input.bufferMonths) || 3, 1, 12)
  const essentials: BucketDraft = {
    name: 'Essentials',
    percent: ess,
    purpose: 'Rent, food, transport and bills',
    usedFor: ['rent', 'food', 'transport', 'bills'],
    reason: `Your essentials are about ${Math.round((input.essentials / income) * 100)}% of income; ${ess}% leaves a little headroom.`,
  }
  const pick = (stab: number, fun: number, extra?: BucketDraft) => {
    const stability = to5(rest * stab)
    const rewards = to5(rest * fun)
    const extraPct = extra ? extra.percent : 0
    const growth = 100 - ess - stability - rewards - extraPct
    return [
      essentials,
      { name: 'Stability', percent: stability, purpose: 'Emergency fund', usedFor: ['emergencies'], floorMonths: months, reason: `Builds toward ${months} month${months === 1 ? '' : 's'} of essentials kept safe.` },
      ...(extra ? [extra] : []),
      { name: 'Growth', percent: growth, purpose: 'Investing and new skills', usedFor: ['investments', 'courses'], reason: input.goal === 'grow' ? 'Your goal is to grow, so the largest share goes here.' : 'Keeps money working for you, even while you focus elsewhere.' },
      { name: 'Rewards', percent: rewards, purpose: 'Joy, gifts and giving', usedFor: ['trips', 'gifts', 'charity'], reason: 'A set amount for fun makes the rest of the plan easier to keep.' },
    ].filter((b) => b.percent > 0)
  }
  if (input.goal === 'safe') return pick(0.45, 0.15)
  if (input.goal === 'debt') {
    const debt = to5(rest * 0.4)
    return pick(0.15, 0.1, { name: 'Debt payoff', percent: debt, purpose: 'Clearing what you owe', usedFor: ['loans', 'cards'], reason: 'Paying debt down first saves the most in interest.' })
  }
  return pick(0.25, 0.15)
}

/** Account names for display, e.g. "Bills, Everyday". */
export const accountNames = (accounts: Account[], ids: string[]) => ids.map((id) => accounts.find((a) => a.id === id)?.name ?? 'Unknown').join(', ')

// ── Bucket notes ──────────────────────────────────────────────────────────────
// A bucket's details live in one free-text note. These read the parts Kashalo acts on.

export interface BucketNotes {
  purpose: string
  usedFor: string[]
  floorMonths?: number
  split?: { label: string; percent: number }[]
  target?: number
}

const RULE = /\b(used for|keep|hold|floor|at least|minimum|split|target|goal|aim)\b/i
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function readSplit(text: string) {
  const body = text.replace(/^.*?\bsplit\b\s*(?:it\s*)?(?:into|as|:)?\s*/i, '')
  const parts = body.split(/\s*(?:\/|,|;|&|\band\b|\+)\s*/i).map((x) => x.trim()).filter(Boolean)
  const out: { label: string; percent: number }[] = []
  for (const p of parts) {
    const m = p.match(/^(\d+(?:\.\d+)?)\s*%?\s*([a-z][a-z \-']*)$/i) ?? p.match(/^([a-z][a-z \-']*?)\s*:?\s*(\d+(?:\.\d+)?)\s*%?$/i)
    if (!m) continue
    const [num, label] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]]
    out.push({ label: cap(label.trim()), percent: Number(num) })
  }
  return out.length >= 2 ? out : undefined
}

/** Reads a bucket's note: what it's for, "used for …", "keep N months", "split …", "target …". */
export function readBucketNotes(notes: string): BucketNotes {
  const sentences = notes.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim().replace(/[.!?]+$/, '')).filter(Boolean)
  const out: BucketNotes = { purpose: '', usedFor: [] }
  for (const s of sentences) {
    const used = s.match(/\bused for:?\s*(.+)$/i)
    if (used) out.usedFor = used[1].split(/\s*(?:,|;|\/|\band\b)\s*/i).map((x) => x.trim().toLowerCase()).filter(Boolean)
    const floor = s.match(/\b(?:keep|hold|floor|at least|minimum)\b[^.\d]*?(\d+(?:\.\d+)?)\s*months?/i) ?? s.match(/(\d+(?:\.\d+)?)\s*-?\s*months?\s*(?:of essentials|buffer|floor|emergency)/i)
    if (floor) out.floorMonths = Number(floor[1])
    if (/\bsplit\b/i.test(s)) out.split = readSplit(s) ?? out.split
    const target = s.match(/\b(?:target|goal|aim(?:ing)? for|save up to)\b\s*(?:of|is|:)?\s*([^\s]*\d[\d,.]*\s*[km]?)/i)
    if (target) {
      const n = Number(target[1].replace(/[^\d.km]/gi, '').replace(/k$/i, 'e3').replace(/m$/i, 'e6'))
      if (Number.isFinite(n) && n > 0) out.target = n
    }
    if (!out.purpose && !RULE.test(s)) out.purpose = s
  }
  return out
}

/** A bucket's note, written from its fields when it has none of its own yet. */
export function notesOf(b: Pick<Bucket, 'purpose' | 'usedFor' | 'floorMonths' | 'split' | 'target' | 'notes'>, currencySymbol = '$') {
  if (b.notes?.trim()) return b.notes
  return [
    b.purpose && `${b.purpose.replace(/[.]+$/, '')}.`,
    b.usedFor?.length && `Used for ${b.usedFor.join(', ')}.`,
    b.floorMonths && `Keep at least ${b.floorMonths} months of essentials.`,
    b.split?.length && `Split ${b.split.map((x) => `${x.percent} ${x.label.toLowerCase()}`).join(' / ')}.`,
    b.target && `Target ${currencySymbol}${b.target.toLocaleString()}.`,
  ].filter(Boolean).join(' ')
}

const isOpen = (s: Share) => s.status === 'todo' || s.status === 'part'

/**
 * Moves an account into another bucket. Open shares that were headed for the account on behalf of
 * its old bucket are re-pointed to that bucket's next account; if the new bucket had no account,
 * its open shares now head here.
 */
export function moveAccount(plan: Plan, incomes: Income[], accountId: string, toBucketId: string): { plan: Plan; incomes: Income[]; repointed: number } {
  const from = plan.buckets.find((b) => b.accountIds.includes(accountId))
  const to = plan.buckets.find((b) => b.id === toBucketId)
  if (!to || from?.id === toBucketId) return { plan, incomes, repointed: 0 }
  const buckets = plan.buckets.map((b) => ({
    ...b,
    accountIds: b.id === toBucketId ? [...b.accountIds.filter((x) => x !== accountId), accountId] : b.accountIds.filter((x) => x !== accountId),
  }))
  const fromNext = from ? buckets.find((b) => b.id === from.id)!.accountIds[0] : undefined
  const toWasEmpty = to.accountIds.filter((x) => x !== accountId).length === 0
  let repointed = 0
  const next = incomes.map((inc) => {
    let changed = false
    const shares = inc.shares.map((s) => {
      if (!isOpen(s)) return s
      if (from && fromNext && s.bucketId === from.id && s.toAccountId === accountId) { changed = true; repointed++; return { ...s, toAccountId: fromNext } }
      if (toWasEmpty && s.bucketId === toBucketId && s.toAccountId !== accountId) { changed = true; repointed++; return { ...s, toAccountId: accountId } }
      return s
    })
    return changed ? { ...inc, shares } : inc
  })
  return { plan: { ...plan, buckets }, incomes: next, repointed }
}

export interface MoveImpact {
  account: Account
  from?: BucketSummary
  to: BucketSummary
  amount: number
  fromAfter: number
  toAfter: number
  repointed: number
  /** The old bucket is left with no account, so its open shares have nowhere new to go. */
  leavesEmpty: boolean
  /** The account becomes where the new bucket's future shares land. */
  becomesMain: boolean
}

/** What moving an account changes, worked out before anything is saved. */
export function moveImpact(plan: Plan, accounts: Account[], bal: Record<string, number>, incomes: Income[], accountId: string, toBucketId: string): MoveImpact | null {
  const account = accounts.find((a) => a.id === accountId)
  if (!account) return null
  const before = bucketSummary(plan, accounts, bal, incomes)
  const moved = moveAccount(plan, incomes, accountId, toBucketId)
  const after = bucketSummary(moved.plan, accounts, bal, moved.incomes)
  const from = before.find((g) => g.accounts.some((a) => a.id === accountId))
  const to = before.find((g) => g.bucket.id === toBucketId)
  if (!to) return null
  const fromB = from && moved.plan.buckets.find((b) => b.id === from.bucket.id)
  return {
    account,
    from,
    to,
    amount: bal[accountId] ?? 0,
    fromAfter: from ? after.find((g) => g.bucket.id === from.bucket.id)?.total ?? 0 : 0,
    toAfter: after.find((g) => g.bucket.id === toBucketId)?.total ?? 0,
    repointed: moved.repointed,
    leavesEmpty: !!fromB && fromB.accountIds.length === 0,
    becomesMain: moved.plan.buckets.find((b) => b.id === toBucketId)!.accountIds[0] === accountId,
  }
}
