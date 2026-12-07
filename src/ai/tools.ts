import { useStore } from '../lib/store'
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
import { money, monthKey, todayISO } from '../lib/format'
import { CATEGORIES, guessCategory } from '../lib/categories'
import type { Page } from '../lib/types'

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
    description: 'Turn every new, understood line of the shared note into loan to-dos (or repayments).',
    parameters: obj({}),
    mutates: true,
  },
  {
    name: 'analyze_statement',
    description: 'Flags from the most recently loaded account statement: unrecorded transfers between own accounts and costs paid by the wrong account.',
    parameters: obj({}),
  },
  {
    name: 'open_page',
    description: 'Show a page of the app to the person.',
    parameters: obj({ page: { type: 'string', enum: ['overview', 'accounts', 'ledger', 'balance', 'note', 'statements', 'settings'] } }, ['page']),
  },
]

const name = (id: string) => useStore.getState().accounts.find((a) => a.id === id)?.name ?? id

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
          .map((a) => ({ id: a.id, name: a.name, held_at: a.institution, kind: a.kind, purpose: a.purpose, pays_for: a.categories, balance: b[a.id], target: a.target ?? null, owed_to_it: pos[a.id] > 0 ? pos[a.id] : 0, it_owes: pos[a.id] < 0 ? -pos[a.id] : 0 })),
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
      const lender = need(findAccount(s.accounts, input.lender as string), input.lender)
      const borrower = need(findAccount(s.accounts, input.borrower as string), input.borrower)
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
      return { result: { ok: true, loan_id: loan.id }, summary: `Recorded: ${borrower.name} owes ${lender.name} ${money(amount)}`, mutated: true }
    }
    case 'mark_transfer_sent': {
      const from = need(findAccount(s.accounts, input.from as string), input.from)
      const to = need(findAccount(s.accounts, input.to as string), input.to)
      const amount = Math.abs(Number(input.amount))
      const st = s.settle(from.id, to.id, amount)
      return {
        result: { ok: true, loans_affected: st.loanIds.length, still_open: openLoans(useStore.getState().loans).length },
        summary: `Marked ${money(amount)} sent from ${from.name} to ${to.name}`,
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
      const acc = need(findAccount(s.accounts, input.account as string), input.account)
      const amount = Number(input.amount)
      const description = String(input.description ?? 'Entry')
      const category = (input.category as string) || guessCategory(description, amount)
      s.addTransaction({ date: (input.date as string) || todayISO(), accountId: acc.id, amount, description, category, kind: amount < 0 ? 'expense' : 'income', source: 'assistant' })
      return { result: { ok: true }, summary: `Added ${money(amount, { sign: true })} · ${description} to ${acc.name}`, mutated: true }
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
      const entries = parseNote(s.note.text, s.accounts)
      return {
        result: entries.map((e) =>
          e.kind === 'unclear'
            ? { line: e.line, status: 'not understood', why: e.why }
            : { line: e.line, status: s.note.imported.includes(e.fingerprint) ? 'already a to-do' : 'new', kind: e.kind, amount: e.amount },
        ),
        summary: 'Read the shared note',
        mutated: false,
      }
    }
    case 'import_note': {
      const r = s.importNote(undefined, 'note')
      return {
        result: r,
        summary: r.loans + r.repayments ? `Added ${r.loans} to-do${r.loans === 1 ? '' : 's'}${r.repayments ? ` and ${r.repayments} repayment${r.repayments === 1 ? '' : 's'}` : ''} from the note` : 'Nothing new in the note',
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
    .map((a) => `- ${a.name} (${a.institution}; ${a.kind}) balance ${money(b[a.id])}${a.target ? `, target ${money(a.target)}` : ''}. For: ${a.purpose}`)
  const open = openLoans(s.loans)
  const loans = open.map((l) => `- ${name(l.borrowerId)} owes ${name(l.lenderId)} ${money(outstanding(l))} (${l.reason}, ${l.date}, id ${l.id})`)
  return [`Accounts:`, ...lines, '', `Open loans (${open.length}):`, ...(loans.length ? loans : ['- none'])].join('\n')
}
