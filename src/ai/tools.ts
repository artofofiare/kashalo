import { rateBetween } from '../lib/format'
import { bankOfAccount } from '../lib/banks'
import { labelOf, noteOptions, useStore } from '../lib/store'
import {
  balances,
  findAccount,
  loanPositions,
  monthlyCashflow,
  netWorth,
  openLoans,
  outstanding,
  pairwiseTransfers,
  simplifiedTransfers,
  spendingByCategory,
} from '../lib/finance'
import { parseNote } from '../lib/noteParser'
import { bucketSummary, floorStatus, makePlan, openShares, pendingPaybacks, recommendPlan, adviseAll, applyNotes, bucketOfAccount, notesOf, shareKey, type Goal } from '../lib/plan'
import { contactTotals, findContact } from '../lib/contacts'
import { money, monthKey, todayISO } from '../lib/format'
import { CATEGORIES, guessCategory } from '../lib/categories'
import type { Cadence, Contact, Page } from '../lib/types'
import { detectRecurring, dueWithin, monthlyTotal, nextDue } from '../lib/bills'
import { LIMIT_CATEGORIES, goalStatus, limitStatus } from '../lib/goals'
import { cashForecast, unusualSpending, weeklyDigest } from '../lib/insights'

/** Provider-neutral tool description (JSON Schema parameters). */
export interface ToolDef {
  name: string
  description: string
  parameters: { type: 'object'; properties: Record<string, unknown>; required: string[]; additionalProperties: false }
  /** Changes data, so the chat shows an Undo button. */
  mutates?: boolean
}

export interface ToolOutcome {
  /** Sent back to the model. */
  result: unknown
  /** One line shown to the person in the chat. */
  summary: string
  mutated: boolean
  navigateTo?: Page
}

const str = (description: string) => ({ type: 'string', description })
const num = (description: string) => ({ type: 'number', description })
const obj = (properties: Record<string, unknown>, required: string[] = []): ToolDef['parameters'] => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})

export const TOOLS: ToolDef[] = [
  {
    name: 'get_overview',
    description: 'Current balances of every account, net worth, open loan total and this month’s spending. Call first when unsure.',
    parameters: obj({}),
  },
  {
    name: 'list_accounts',
    description: 'All accounts with id, where they are held (institution), what they are for (purpose), balance, target and what they owe or are owed.',
    parameters: obj({}),
  },
  {
    name: 'list_open_loans',
    description: 'Unbalanced loans between accounts (money one account took from or was covered by another) still waiting to be paid back.',
    parameters: obj({}),
  },
  {
    name: 'suggest_transfers',
    description:
      'Exactly how much to send from which account to which to balance every open loan. "pairwise" gives one transfer per pair of accounts (easy to trace); "simplified" gives the fewest transfers overall.',
    parameters: obj({ mode: { type: 'string', enum: ['pairwise', 'simplified'], description: 'Default pairwise.' } }),
  },
  {
    name: 'record_loan',
    description:
      'Record that one account took money from another (mode "transfer") or that one account paid a cost belonging to another (mode "covered"). The lender is owed the amount back.',
    parameters: obj(
      {
        lender: str('Account the money came from / that paid. Name or id.'),
        borrower: str('Account that received the money / owes it back. Name or id.'),
        amount: num('Positive amount.'),
        reason: str('Short reason, e.g. "Groceries before payday".'),
        date: str('YYYY-MM-DD, default today.'),
        mode: { type: 'string', enum: ['transfer', 'covered'] },
      },
      ['lender', 'borrower', 'amount', 'reason'],
    ),
    mutates: true,
  },
  {
    name: 'mark_transfer_sent',
    description:
      'The person has actually sent money from one account to another to pay back loans. Records the repayment and marks the loans it covers as balanced (partial amounts pay oldest loans first).',
    parameters: obj({ from: str('Account the money was sent from.'), to: str('Account that received it.'), amount: num('Amount sent.') }, ['from', 'to', 'amount']),
    mutates: true,
  },
  {
    name: 'mark_loans_balanced',
    description: 'Mark specific loans as fully balanced by id (from list_open_loans).',
    parameters: obj({ loan_ids: { type: 'array', items: { type: 'string' } } }, ['loan_ids']),
    mutates: true,
  },
  {
    name: 'add_transaction',
    description: 'Add spending (negative amount) or income (positive amount) to an account.',
    parameters: obj(
      {
        account: str('Account name or id.'),
        amount: num('Signed amount: negative for spending.'),
        description: str('Merchant or description.'),
        category: { type: 'string', enum: [...CATEGORIES] },
        date: str('YYYY-MM-DD, default today.'),
        contact: str('Optional: who was paid or who paid. A contact name; a new one is added if needed.'),
      },
      ['account', 'amount', 'description'],
    ),
    mutates: true,
  },
  {
    name: 'spending_summary',
    description: 'Spending by category for a month, plus income vs spending for the last six months.',
    parameters: obj({ month: str('YYYY-MM, default this month.') }),
  },
  {
    name: 'read_shared_note',
    description: 'Read the shared money-moves note and see which lines are already to-dos, which are new, and which could not be understood.',
    parameters: obj({}),
  },
  {
    name: 'import_note',
    description: 'Queue every new, understood line of the shared note on Balance: loans to pay back, repayments, and money in. Nothing changes balances until the person marks each one sent or received.',
    parameters: obj({}),
    mutates: true,
  },
  {
    name: 'analyze_statement',
    description: 'Flags from the most recently loaded account statement: unrecorded transfers between own accounts and costs paid by the wrong account.',
    parameters: obj({}),
  },
  {
    name: 'get_plan',
    description:
      'The person’s plan. Every account sits in exactly one bucket. Per bucket: percent, purpose, its banks, "this_month" (its share of income logged this month, how much is placed) and "total" (the balance of all its banks). Also everything still to send: income shares (already netted against loans) and loan paybacks.',
    parameters: obj({}),
  },
  {
    name: 'list_contacts',
    description: 'The person’s contacts (people, organisations, customers, bots) with phone, email and money in/out with each.',
    parameters: obj({}),
  },
  {
    name: 'add_contact',
    description: 'Add a contact: someone money comes from or goes to.',
    parameters: obj(
      {
        name: str('Name.'),
        kind: { type: 'string', enum: ['person', 'organisation', 'customer', 'bot'] },
        phone: str('Optional phone.'),
        email: str('Optional email.'),
      },
      ['name'],
    ),
    mutates: true,
  },
  {
    name: 'move_account',
    description: 'Move an account into another bucket of the plan. Every account sits in exactly one bucket.',
    parameters: obj({ account: str('Account name or id.'), bucket: str('Bucket name.') }, ['account', 'bucket']),
    mutates: true,
  },
  {
    name: 'recommend_plan',
    description:
      'Suggest a percentage plan from four answers. Ask the person for any you do not know: monthly income, monthly essentials cost, main goal (grow / safe / debt) and months of safety buffer. Returns buckets with a one-line reason each; show them and offer to save with set_plan.',
    parameters: obj(
      {
        monthly_income: num('Typical monthly income.'),
        essentials: num('Monthly cost of rent, food, transport and bills.'),
        goal: { type: 'string', enum: ['grow', 'safe', 'debt'] },
        buffer_months: num('Months of essentials to keep as a safety buffer.'),
      },
      ['monthly_income', 'essentials', 'goal', 'buffer_months'],
    ),
  },
  {
    name: 'set_plan',
    description: 'Create or replace the percentage plan. Percents must add up to 100. Accounts are names or ids; the first account of a bucket is where its shares are sent.',
    parameters: obj(
      {
        name: str('Plan name, e.g. "Growth first".'),
        buckets: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: str('Bucket name.'),
              percent: num('Percent of each income.'),
              purpose: str('What it is for.'),
              used_for: { type: 'array', items: { type: 'string' } },
              accounts: { type: 'array', items: { type: 'string' }, description: 'Optional. Accounts left out are sorted into their best-guess bucket.' },
              floor_months: num('Optional: keep at least this many months of essentials in it.'),
              notes: str('Optional: the bucket’s notes in plain words, e.g. "Emergency fund. Keep 6 months of essentials. Split 50 active / 50 pending. Target $10,000." Floor, split and target are read from them.'),
            },
            required: ['name', 'percent'],
            additionalProperties: false,
          },
        },
      },
      ['name', 'buckets'],
    ),
    mutates: true,
  },
  {
    name: 'log_income',
    description: 'Record money that came into an account and split it by the plan into shares to send. When the amount is in another currency (₦50k, £20, 50 usd), pass its currency; today’s live rate is used unless you give one.',
    parameters: obj(
      {
        amount: num('Amount as received.'),
        account: str('Account it came into. Name or id.'),
        currency: str('Optional currency code of the amount, e.g. NGN, when not the main currency.'),
        rate: num('Optional. Units of that currency per one main-currency unit; leave out to use the live rate.'),
        from: str('Optional: the contact it came from (person, organisation, customer or bot). Added to Contacts if new.'),
        note: str('Optional notes about this money.'),
        date: str('YYYY-MM-DD, default today.'),
      },
      ['amount', 'account'],
    ),
    mutates: true,
  },
  {
    name: 'mark_share',
    description: 'Mark one bucket’s share of an income as sent, part-sent (with amount) or kept in the receiving account. Use get_plan for income ids and bucket names.',
    parameters: obj(
      {
        income_id: str('Income id from get_plan.'),
        bucket: str('Bucket name.'),
        status: { type: 'string', enum: ['sent', 'part', 'kept'] },
        amount: num('For "part" (or a different sent amount): how much was sent.'),
        note: str('Optional note.'),
      },
      ['income_id', 'bucket', 'status'],
    ),
    mutates: true,
  },
  {
    name: 'list_bills',
    description: 'Bills and subscriptions: each with amount, how often, next due date and bucket, plus the monthly total and repeats spotted in the ledger that are not bills yet.',
    parameters: obj({}),
  },
  {
    name: 'add_bill',
    description: 'Add a bill or subscription that repeats.',
    parameters: obj(
      {
        name: str('e.g. Internet'),
        amount: num('In the main currency.'),
        cadence: { type: 'string', enum: ['weekly', 'monthly', 'quarterly', 'yearly'] },
        next_date: str('Next due date, YYYY-MM-DD.'),
        account: str('Optional account it is paid from.'),
      },
      ['name', 'amount', 'cadence', 'next_date'],
    ),
    mutates: true,
  },
  {
    name: 'set_spending_limit',
    description: 'Set a monthly spending limit for a category (Food covers Groceries and Dining), optionally inside a plan bucket. Alerts come at 80% and 100%.',
    parameters: obj({ category: str(`One of: Food, Bills, Fun, ${CATEGORIES.join(', ')}.`), amount: num('Per month, in the main currency.'), bucket: str('Optional bucket name.') }, ['category', 'amount']),
    mutates: true,
  },
  {
    name: 'set_savings_goal',
    description: 'Set a savings goal with a target and date, saved in a bucket or account. Kash shows progress and the monthly amount needed.',
    parameters: obj({ name: str('What it is for.'), target: num('In the main currency.'), date: str('YYYY-MM-DD.'), bucket: str('Optional bucket name.'), account: str('Optional account name.') }, ['name', 'target', 'date']),
    mutates: true,
  },
  {
    name: 'limits_and_goals',
    description: 'How each spending limit and savings goal is going this month.',
    parameters: obj({}),
  },
  {
    name: 'read_bank_alerts',
    description: 'Read pasted bank alert SMS or emails (debit/credit) into transactions waiting for review on the Connect bank page. Nothing reaches the ledger until the person says yes. Never ask for bank passwords.',
    parameters: obj({ text: str('The alerts as pasted, one or many.') }, ['text']),
    mutates: true,
  },
  {
    name: 'bank_review',
    description: 'Transactions from bank alerts waiting for review, with the account Kash matched and any that look like duplicates.',
    parameters: obj({}),
  },
  {
    name: 'get_insights',
    description: 'Kash’s proactive read: this week in a few lines, categories running above their usual pace, and a 30-day cash forecast from income, bills and average spending.',
    parameters: obj({}),
  },
  {
    name: 'open_page',
    description: 'Show a page of the app to the person.',
    parameters: obj({ page: { type: 'string', enum: ['overview', 'plan', 'accounts', 'contacts', 'ledger', 'balance', 'bills', 'note', 'statements', 'bank', 'settings'] } }, ['page']),
  },
]

/** A contact's id from a name: an existing one, or a new person added on the spot. */
function contactFor(text: string | undefined) {
  const t = text?.trim()
  if (!t) return undefined
  const s = useStore.getState()
  return (findContact(s.contacts, t) ?? s.addContact({ name: t, kind: 'person' })).id
}

/** How Kash names an account in replies: "Bucket (Bank)" when the person groups by plan. */
const name = (id: string) => labelOf(useStore.getState(), id)
const bankName = (id: string) => useStore.getState().accounts.find((a) => a.id === id)?.name ?? id

function need(acc: ReturnType<typeof findAccount>, raw: unknown) {
  if (!acc) throw new Error(`No account matches "${String(raw)}". Use list_accounts for exact names.`)
  return acc
}

export function runTool(tool: string, input: Record<string, unknown>): ToolOutcome {
  const s = useStore.getState()
  const ledger = s
  switch (tool) {
    case 'get_overview': {
      const b = balances(ledger)
      const open = openLoans(s.loans)
      const spend = spendingByCategory(ledger).reduce((x, c) => x + c.total, 0)
      return {
        result: {
          today: todayISO(),
          currency: s.currency,
          net_worth: netWorth(ledger),
          balances: s.accounts.filter((a) => !a.archived).map((a) => ({ account: a.name, balance: b[a.id] })),
          open_loans: open.length,
          open_loan_total: +open.reduce((x, l) => x + outstanding(l), 0).toFixed(2),
          spending_this_month: +spend.toFixed(2),
        },
        summary: 'Read your overview',
        mutated: false,
      }
    }
    case 'list_accounts': {
      const b = balances(ledger)
      const pos = loanPositions(ledger)
      return {
        result: s.accounts
          .filter((a) => !a.archived)
          .map((a) => ({ id: a.id, name: a.name, bucket: bucketOfAccount(s.plan, a.id)?.name ?? null, held_at: a.institution, bank: bankOfAccount(a, s.banks)?.name ?? null, last4: a.last4 ?? null, kind: a.kind, purpose: a.purpose, pays_for: a.categories, balance: b[a.id], target: a.target ?? null, owed_to_it: pos[a.id] > 0 ? pos[a.id] : 0, it_owes: pos[a.id] < 0 ? -pos[a.id] : 0 })),
        summary: 'Read your accounts',
        mutated: false,
      }
    }
    case 'list_open_loans': {
      const open = openLoans(s.loans)
      return {
        result: open.map((l) => ({ id: l.id, date: l.date, lender: name(l.lenderId), borrower: name(l.borrowerId), outstanding: outstanding(l), original: l.amount, reason: l.reason, mode: l.mode })),
        summary: `Checked ${open.length} open loan${open.length === 1 ? '' : 's'}`,
        mutated: false,
      }
    }
    case 'suggest_transfers': {
      const mode = input.mode === 'simplified' ? 'simplified' : 'pairwise'
      const t = mode === 'simplified' ? simplifiedTransfers(ledger) : pairwiseTransfers(s.loans).filter((x) => x.amount > 0)
      return {
        result: { mode, transfers: t.map((x) => ({ send_from: name(x.fromId), send_to: name(x.toId), amount: x.amount })) },
        summary: `Worked out ${t.length} transfer${t.length === 1 ? '' : 's'} to balance`,
        mutated: false,
        navigateTo: 'balance',
      }
    }
    case 'record_loan': {
      const lender = need(findAccount(s.accounts, input.lender as string, s.plan), input.lender)
      const borrower = need(findAccount(s.accounts, input.borrower as string, s.plan), input.borrower)
      if (lender.id === borrower.id) throw new Error('Lender and borrower must be different accounts.')
      const amount = Math.abs(Number(input.amount))
      if (!amount) throw new Error('Amount must be a positive number.')
      const loan = s.addLoan({
        date: (input.date as string) || todayISO(),
        lenderId: lender.id,
        borrowerId: borrower.id,
        amount,
        reason: (input.reason as string) || 'Loan',
        mode: input.mode === 'covered' ? 'covered' : 'transfer',
        source: 'assistant',
      })
      return { result: { ok: true, loan_id: loan.id }, summary: `Recorded: ${name(borrower.id)} owes ${name(lender.id)} ${money(amount)}`, mutated: true }
    }
    case 'mark_transfer_sent': {
      const from = need(findAccount(s.accounts, input.from as string, s.plan), input.from)
      const to = need(findAccount(s.accounts, input.to as string, s.plan), input.to)
      const amount = Math.abs(Number(input.amount))
      const st = s.settle(from.id, to.id, amount)
      return {
        result: { ok: true, loans_affected: st.loanIds.length, still_open: openLoans(useStore.getState().loans).length },
        summary: `Marked ${money(amount)} sent from ${name(from.id)} to ${name(to.id)}`,
        mutated: true,
      }
    }
    case 'mark_loans_balanced': {
      const ids = (input.loan_ids as string[]) ?? []
      const valid = ids.filter((id) => s.loans.some((l) => l.id === id && l.status === 'open'))
      if (!valid.length) throw new Error('None of those ids are open loans.')
      s.markLoansBalanced(valid)
      return { result: { ok: true, balanced: valid.length }, summary: `Marked ${valid.length} loan${valid.length === 1 ? '' : 's'} balanced`, mutated: true }
    }
    case 'add_transaction': {
      const acc = need(findAccount(s.accounts, input.account as string, s.plan), input.account)
      const amount = Number(input.amount)
      const description = String(input.description ?? 'Entry')
      const category = (input.category as string) || guessCategory(description, amount)
      const contactId = contactFor(input.contact as string | undefined)
      s.addTransaction({ date: (input.date as string) || todayISO(), accountId: acc.id, amount, description, category, kind: amount < 0 ? 'expense' : 'income', source: 'assistant', contactId })
      return { result: { ok: true }, summary: `Added ${money(amount, { sign: true })} · ${description} to ${name(acc.id)}`, mutated: true }
    }
    case 'spending_summary': {
      const month = (input.month as string) || monthKey(todayISO())
      return {
        result: { month, by_category: spendingByCategory(ledger, month), last_six_months: monthlyCashflow(ledger, 6) },
        summary: 'Summarised your spending',
        mutated: false,
      }
    }
    case 'read_shared_note': {
      const entries = parseNote(s.note.text, s.accounts, noteOptions(s))
      return {
        result: entries.map((e) =>
          e.kind === 'unclear'
            ? { line: e.line, status: 'not understood', why: e.why }
            : { line: e.line, status: s.note.imported.includes(e.fingerprint) ? 'already queued' : 'new', kind: e.kind, amount: e.amount },
        ),
        summary: 'Read the shared note',
        mutated: false,
      }
    }
    case 'import_note': {
      const r = s.importNote(undefined, 'note')
      return {
        result: r,
        summary: r.loans + r.repayments + r.inflows ? `Queued ${r.loans + r.repayments + r.inflows} from the note` : 'Nothing new in the note',
        mutated: r.loans + r.repayments > 0,
      }
    }
    case 'analyze_statement': {
      const st = s.statement
      if (!st) return { result: { error: 'No statement loaded. Ask the person to drop a CSV on the Statements page.' }, summary: 'No statement loaded yet', mutated: false, navigateTo: 'statements' }
      const rows = new Map(st.rows.map((r) => [r.id, r]))
      const flagged = st.flags.filter((f) => ['transfer-out', 'transfer-in', 'covered'].includes(f.kind))
      return {
        result: {
          account: name(st.accountId),
          rows: st.rows.length,
          needs_balancing: flagged.map((f) => ({ date: rows.get(f.rowId)?.date, description: rows.get(f.rowId)?.description, amount: rows.get(f.rowId)?.amount, issue: f.message, status: f.handled ?? 'pending' })),
        },
        summary: `Reviewed ${st.rows.length} statement lines`,
        mutated: false,
        navigateTo: 'statements',
      }
    }
    case 'get_plan': {
      if (!s.plan) return { result: { plan: null, hint: 'No plan yet. Offer presets (50/30/20, Growth first 50/20/15/15, 70/20/10) or recommend_plan.' }, summary: 'No plan set up yet', mutated: false }
      const plan = s.plan
      const todos = openShares(s.incomes)
      const advice = adviseAll(s.incomes, s.loans)
      const paybacks = pendingPaybacks(pairwiseTransfers(s.loans).filter((t) => t.amount > 0), s.incomes, s.loans)
      return {
        result: {
          name: plan.name,
          buckets: bucketSummary(plan, s.accounts, balances(s), s.incomes).map((r) => ({
            name: r.bucket.name, percent: r.bucket.percent, purpose: r.bucket.purpose, used_for: r.bucket.usedFor, banks: r.accounts.map((a) => a.name),
            this_month: r.thisMonth, placed_this_month: r.placed, still_to_send_this_month: r.toSend, total: r.total,
            notes: notesOf(r.bucket), floor_months: r.bucket.floorMonths ?? null, split: r.bucket.split ?? null, target: r.bucket.target ?? null, floor: floorStatus(r.bucket, s),
          })),
          to_send: [
            ...todos.map(({ income, share }) => {
              const adv = advice.get(shareKey(income.id, share.bucketId))
              return { kind: 'income share', income_id: income.id, date: income.date, bucket: plan.buckets.find((b) => b.id === share.bucketId)?.name, from: name(income.accountId), to: name(share.toAccountId), send_now: adv?.send, netted_against_loans: adv?.netted }
            }),
            ...paybacks.map((t) => ({ kind: 'loan payback', from: name(t.fromId), to: name(t.toId), send_now: t.amount, loans: t.loanIds.length })),
          ],
        },
        summary: `Read your plan · ${todos.length} share${todos.length === 1 ? '' : 's'} to send`,
        mutated: false,
      }
    }
    case 'list_contacts': {
      const totals = contactTotals(s.transactions)
      return {
        result: s.contacts.map((c) => ({ id: c.id, name: c.name, kind: c.kind, phone: c.phone ?? null, email: c.email ?? null, money_in: totals[c.id]?.in ?? 0, money_out: totals[c.id]?.out ?? 0, entries: totals[c.id]?.n ?? 0 })),
        summary: `Read ${s.contacts.length} contact${s.contacts.length === 1 ? '' : 's'}`,
        mutated: false,
      }
    }
    case 'add_contact': {
      const nameIn = String(input.name ?? '').trim()
      if (!nameIn) throw new Error('A contact needs a name.')
      const existing = findContact(s.contacts, nameIn)
      if (existing && existing.name.toLowerCase() === nameIn.toLowerCase()) return { result: { ok: true, id: existing.id, existed: true }, summary: `${existing.name} is already a contact`, mutated: false }
      const c = s.addContact({ name: nameIn, kind: (input.kind as Contact['kind']) ?? 'person', phone: (input.phone as string) || undefined, email: (input.email as string) || undefined })
      return { result: { ok: true, id: c.id }, summary: `Added ${c.name} to contacts`, mutated: true, navigateTo: 'contacts' }
    }
    case 'move_account': {
      if (!s.plan) throw new Error('There is no plan yet, so there are no buckets.')
      const acc = need(findAccount(s.accounts, input.account as string, s.plan), input.account)
      const b = s.plan.buckets.find((x) => x.name.toLowerCase() === String(input.bucket).trim().toLowerCase())
      if (!b) throw new Error(`No bucket called “${input.bucket}”. Buckets: ${s.plan.buckets.map((x) => x.name).join(', ')}.`)
      s.checkpoint()
      s.assignAccount(acc.id, b.id)
      return { result: { ok: true }, summary: `Moved ${acc.name} into ${b.name}`, mutated: true }
    }
    case 'recommend_plan': {
      const buckets = recommendPlan({ monthlyIncome: Number(input.monthly_income), essentials: Number(input.essentials), goal: (input.goal as Goal) ?? 'grow', bufferMonths: Number(input.buffer_months) || 3 })
      return { result: { buckets: buckets.map((b) => ({ name: b.name, percent: b.percent, purpose: b.purpose, reason: b.reason, floor_months: b.floorMonths ?? null })) }, summary: `Suggested ${buckets.map((b) => `${b.name} ${b.percent}%`).join(' · ')}`, mutated: false }
    }
    case 'set_plan': {
      const raw = (input.buckets as { name: string; percent: number; purpose?: string; used_for?: string[]; accounts?: string[]; floor_months?: number; notes?: string }[]) ?? []
      const total = raw.reduce((x, b) => x + Number(b.percent), 0)
      if (Math.abs(total - 100) > 0.01) throw new Error(`Percents add up to ${total}, not 100.`)
      const plan = makePlan(String(input.name || 'My plan'), raw.map((b) => ({
        name: b.name,
        percent: Number(b.percent),
        purpose: b.purpose ?? '',
        usedFor: b.used_for ?? [],
        accountIds: (b.accounts ?? []).map((a) => need(findAccount(s.accounts, a, s.plan), a).id),
        floorMonths: b.floor_months || undefined,
        notes: b.notes,
      })).map(applyNotes))
      s.setPlan(plan)
      return { result: { ok: true }, summary: `Saved plan ${plan.name}: ${plan.buckets.map((b) => `${b.name} ${b.percent}%`).join(' · ')}`, mutated: true, navigateTo: 'plan' }
    }
    case 'log_income': {
      if (!s.plan) throw new Error('There is no plan yet, so income cannot be split. Set one up first (set_plan or recommend_plan).')
      const acc = need(findAccount(s.accounts, input.account as string, s.plan), input.account)
      const raw = Math.abs(Number(input.amount))
      const cur = (input.currency as string | undefined)?.toUpperCase()
      const foreign = cur && cur !== s.currency
      const rate = Number(input.rate) || (foreign && s.fx?.currency === cur ? s.fx.rate : foreign && s.rates?.[cur!] ? rateBetween(s.rates, s.currency, cur!) : 0)
      if (foreign && !rate) throw new Error(`I need the rate for ${cur}: how many ${cur} make one ${s.currency}?`)
      const amount = foreign ? +(raw / rate).toFixed(2) : raw
      if (foreign) s.setFx({ currency: cur!, rate })
      const contactId = contactFor(input.from as string | undefined)
      const inc = useStore.getState().logIncome({ amount, accountId: acc.id, date: (input.date as string) || todayISO(), contactId, note: input.note as string | undefined, original: foreign ? { amount: raw, currency: cur!, rate } : undefined })
      if (!inc) throw new Error('Could not log that income.')
      const now = useStore.getState()
      const advice = adviseAll(now.incomes, now.loans)
      return {
        result: {
          income_id: inc.id,
          amount: inc.amount,
          shares: inc.shares.map((sh) => {
            const adv = advice.get(shareKey(inc.id, sh.bucketId))
            return { bucket: now.plan!.buckets.find((b) => b.id === sh.bucketId)?.name, amount: sh.amount, status: sh.status, send_to: name(sh.toAccountId), send_now: adv?.send ?? 0, netted_against_loans: adv?.netted ?? 0 }
          }),
        },
        summary: `Logged ${money(inc.amount)} into ${name(acc.id)} and split it by ${now.plan!.name}`,
        mutated: true,
        navigateTo: 'plan',
      }
    }
    case 'mark_share': {
      const inc = s.incomes.find((i) => i.id === input.income_id)
      const b = s.plan?.buckets.find((x) => x.name.toLowerCase() === String(input.bucket).toLowerCase())
      if (!inc || !b) throw new Error('No matching income or bucket. Use get_plan first.')
      const status = input.status as 'sent' | 'part' | 'kept'
      s.markShare(inc.id, b.id, status, { amount: input.amount ? Number(input.amount) : undefined, note: input.note as string | undefined })
      return { result: { ok: true }, summary: `${b.name} share marked ${status}`, mutated: true }
    }
    case 'list_bills': {
      const today = todayISO()
      const bills = s.bills.map((b) => ({ name: b.name, amount: b.amount, cadence: b.cadence, next_due: nextDue(b, today), bucket: b.accountId ? bucketOfAccount(s.plan, b.accountId)?.name : undefined, paid_from: b.accountId ? name(b.accountId) : undefined }))
      const known = new Set([...s.bills.map((b) => b.key), ...s.billsDismissed])
      const spotted = detectRecurring(s.transactions, s.statement?.rows ?? [], today).filter((x) => !known.has(x.key)).map((x) => ({ name: x.name, amount: x.amount, cadence: x.cadence, next_due: x.nextDate }))
      return { result: { monthly_total: +monthlyTotal(s.bills).toFixed(2), due_this_week: dueWithin(s.bills, 7, today).map((x) => x.bill.name), bills, spotted_not_added: spotted }, summary: `Read ${s.bills.length} bills`, mutated: false }
    }
    case 'add_bill': {
      const acc = input.account ? need(findAccount(s.accounts, String(input.account), s.plan), input.account) : undefined
      const b = s.addBill({ name: String(input.name), amount: Number(input.amount), cadence: input.cadence as Cadence, nextDate: String(input.next_date), accountId: acc?.id, remindDays: 3, source: 'manual' })
      return { result: { ok: true, id: b.id }, summary: `Added bill ${b.name} · ${money(b.amount)} ${b.cadence}`, mutated: true, navigateTo: 'bills' }
    }
    case 'set_spending_limit': {
      const cat = LIMIT_CATEGORIES.find((c) => c.toLowerCase() === String(input.category).toLowerCase())
      if (!cat) throw new Error(`Unknown category ${String(input.category)}. Use one of: ${LIMIT_CATEGORIES.join(', ')}.`)
      const bucket = input.bucket ? s.plan?.buckets.find((x) => x.name.toLowerCase() === String(input.bucket).toLowerCase()) : undefined
      const prev = s.limits.find((l) => l.category === cat && (l.bucketId ?? '') === (bucket?.id ?? ''))
      s.setLimit({ id: prev?.id, category: cat, amount: Number(input.amount), bucketId: bucket?.id })
      return { result: { ok: true }, summary: `${cat} limit set to ${money(Number(input.amount))} a month${bucket ? ` in ${bucket.name}` : ''}`, mutated: true, navigateTo: 'plan' }
    }
    case 'set_savings_goal': {
      const bucket = input.bucket ? s.plan?.buckets.find((x) => x.name.toLowerCase() === String(input.bucket).toLowerCase()) : undefined
      const acc = !bucket && input.account ? need(findAccount(s.accounts, String(input.account), s.plan), input.account) : undefined
      s.setGoal({ name: String(input.name), target: Number(input.target), date: String(input.date), bucketId: bucket?.id, accountId: acc?.id })
      return { result: { ok: true }, summary: `Goal “${String(input.name)}”: ${money(Number(input.target))} by ${String(input.date)}`, mutated: true, navigateTo: 'plan' }
    }
    case 'limits_and_goals': {
      const bal = balances(s)
      return {
        result: {
          limits: s.limits.map((l) => { const st = limitStatus(l, s.transactions, s.plan); return { category: l.category, limit: l.amount, spent: +st.spent.toFixed(2), percent: Math.round(st.pct), status: st.level } }),
          goals: s.goals.map((g) => { const st = goalStatus(g, bal, s.plan); return { name: g.name, target: g.target, by: g.date, saved: +st.saved.toFixed(2), percent: Math.round(st.pct), per_month_needed: +st.perMonth.toFixed(2) } }),
        },
        summary: 'Read limits and goals',
        mutated: false,
      }
    }
    case 'read_bank_alerts': {
      const n = s.addBankAlerts(String(input.text ?? ''))
      const st = useStore.getState()
      return { result: { new_to_review: n, waiting: st.bankReview.length, unmatched_account: st.bankReview.filter((x) => !x.accountId).length }, summary: n ? `${n} bank transaction${n === 1 ? '' : 's'} to review` : 'No new bank transactions', mutated: n > 0, navigateTo: 'bank' }
    }
    case 'bank_review': {
      return {
        result: s.bankReview.map((x) => ({ date: x.date, description: x.description, amount: x.amount, account: x.accountId ? labelOf(s, x.accountId) : null, category: x.category, looks_like_duplicate: !!x.duplicateOf })),
        summary: 'Read the bank review list',
        mutated: false,
      }
    }
    case 'get_insights': {
      const bal = balances(s)
      const r2 = (n: number) => +n.toFixed(2)
      const f = cashForecast(s, bal)
      return {
        result: {
          this_week: weeklyDigest(s, bal, (n) => money(n, { cents: false })).map((i) => i.text),
          unusual_spending: unusualSpending(s.transactions).map((u) => ({ category: u.category, this_month: r2(u.thisMonth), usual_by_now: r2(u.usual), percent_up: Math.round(u.change) })),
          forecast_30_days: { today: r2(f.start), in_30_days: r2(f.end), lowest: r2(f.low.balance), lowest_on: f.low.date, income_expected: r2(f.incomeIn), bills_due: r2(f.billsOut), daily_spend: r2(f.dailySpend) },
        },
        summary: 'Read this week and the 30-day forecast',
        mutated: false,
      }
    }
    case 'open_page': {
      const page = input.page as Page
      return { result: { ok: true }, summary: `Opened ${page}`, mutated: false, navigateTo: page }
    }
  }
  throw new Error(`Unknown tool ${tool}`)
}

/** Compact snapshot for the system prompt so the model starts with context. */
export function contextSnapshot(): string {
  const s = useStore.getState()
  const b = balances(s)
  const lines = s.accounts
    .filter((a) => !a.archived)
    .map((a) => `- ${a.name}${bucketOfAccount(s.plan, a.id) ? ` [bucket ${bucketOfAccount(s.plan, a.id)!.name}]` : ''} (${bankOfAccount(a, s.banks)?.name ?? a.institution}${a.last4 ? ` ··${a.last4}` : ''}; ${a.kind}) balance ${money(b[a.id])}${a.target ? `, target ${money(a.target)}` : ''}. For: ${a.purpose}`)
  const open = openLoans(s.loans)
  const loans = open.map((l) => `- ${name(l.borrowerId)} owes ${name(l.lenderId)} ${money(outstanding(l))} (${l.reason}, ${l.date}, id ${l.id})`)
  const plan = s.plan ? [`Plan "${s.plan.name}": ${s.plan.buckets.map((b) => `${b.name} ${b.percent}% (in ${b.accountIds.map(bankName).join(', ') || 'no account yet'})`).join('; ')}. Shares still to send: ${openShares(s.incomes).length}.`] : ['No income plan yet.']
  const fx = s.fx ? [`Second currency: ${s.fx.currency}, 1 ${s.currency} = ${s.fx.rate} ${s.fx.currency}.`] : []
  const people = s.contacts.length ? [`Contacts: ${s.contacts.map((c) => `${c.name} (${c.kind})`).join(', ')}.`] : ['No contacts yet.']
  return [`Accounts:`, ...lines, '', `Open loans (${open.length}):`, ...(loans.length ? loans : ['- none']), '', ...plan, ...fx, ...people].join('\n')
}
