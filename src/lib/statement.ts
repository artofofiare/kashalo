import Papa from 'papaparse'
import type { Account, LoadedStatement, Loan, Settlement, StatementFlag, StatementRow, Transaction } from './types'
import { guessCategory } from './categories'
import { daysBetween, parseAmount, toISO, uid } from './format'

function normDate(raw: string): string | null {
  const s = raw.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (m) {
    let [, a, b, y] = m
    const year = y.length === 2 ? `20${y}` : y
    // Prefer month/day unless the first part can't be a month.
    if (Number(a) > 12) [a, b] = [b, a]
    return `${year}-${a.padStart(2, '0')}-${b.padStart(2, '0')}`
  }
  const d = new Date(s)
  return isNaN(d.getTime()) ? null : toISO(d)
}

const pick = (headers: string[], ...names: RegExp[]) => headers.find((h) => names.some((n) => n.test(h)))

/**
 * Reads a CSV export (or pasted CSV-ish text) into rows. Handles a single signed "amount"
 * column or separate debit / credit columns, and headerless "date, description, amount" text.
 */
export function parseStatementText(text: string): StatementRow[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  const firstLine = trimmed.split('\n')[0].toLowerCase()
  const hasHeader = /date|description|amount|debit|credit|details|narration/.test(firstLine)
  const rows: StatementRow[] = []
  if (hasHeader) {
    const parsed = Papa.parse<Record<string, string>>(trimmed, { header: true, skipEmptyLines: true })
    const headers = parsed.meta.fields ?? []
    const hDate = pick(headers, /date/i)
    const hDesc = pick(headers, /desc|details|narration|memo|payee|merchant|name/i)
    const hAmt = pick(headers, /^amount$|amount/i)
    const hDebit = pick(headers, /debit|withdraw|money out|paid out/i)
    const hCredit = pick(headers, /credit|deposit|money in|paid in/i)
    for (const r of parsed.data) {
      const date = hDate ? normDate(r[hDate] ?? '') : null
      if (!date) continue
      let amount: number | null = null
      if (hDebit || hCredit) {
        const d = hDebit ? parseAmount(r[hDebit] ?? '') : null
        const c = hCredit ? parseAmount(r[hCredit] ?? '') : null
        if (d) amount = -Math.abs(d)
        else if (c) amount = Math.abs(c)
      }
      if (amount === null && hAmt) amount = parseAmount(r[hAmt] ?? '')
      if (amount === null || amount === 0) continue
      const description = (hDesc ? r[hDesc] : '')?.trim() || 'Unlabelled'
      rows.push({ id: uid('row'), date, description, amount, category: guessCategory(description, amount) })
    }
  } else {
    for (const line of trimmed.split('\n')) {
      const parts = Papa.parse<string[]>(line.trim()).data[0] ?? []
      if (parts.length < 3) continue
      const date = normDate(parts[0])
      const amount = parseAmount(parts[parts.length - 1])
      if (!date || amount === null) continue
      const description = parts.slice(1, -1).join(', ').trim()
      rows.push({ id: uid('row'), date, description, amount, category: guessCategory(description, amount) })
    }
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date))
}


function matchAccount(desc: string, accounts: Account[], self: string): Account | undefined {
  const d = desc.toLowerCase()
  return accounts
    .filter((a) => a.id !== self && !a.archived)
    .find((a) =>
      [a.name, a.institution.split('·')[0], ...a.aliases]
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length >= 3)
        .some((s) => d.includes(s)),
    )
}

/**
 * Looks through a statement for the account `accountId` and flags where balancing is needed:
 * transfers to or from your own accounts that have no matching loan or repayment, and costs
 * that belong to another account's purpose.
 */
export function analyzeStatement(
  accountId: string,
  rows: StatementRow[],
  ctx: { accounts: Account[]; loans: Loan[]; settlements: Settlement[]; transactions: Transaction[] },
): StatementFlag[] {
  const flags: StatementFlag[] = []
  const self = ctx.accounts.find((a) => a.id === accountId)
  for (const row of rows) {
    const other = matchAccount(row.description, ctx.accounts, accountId)
    const amt = Math.abs(row.amount)
    const near = (d: string) => Math.abs(daysBetween(d, row.date)) <= 3
    const close = (x: number) => Math.abs(x - amt) < 0.01

    if (other) {
      const out = row.amount < 0
      const lenderId = out ? accountId : other.id
      const borrowerId = out ? other.id : accountId
      const knownLoan = ctx.loans.find((l) => l.lenderId === lenderId && l.borrowerId === borrowerId && close(l.amount) && near(l.date))
      const knownSettle = ctx.settlements.find(
        (s) => ((s.fromId === accountId && s.toId === other.id) || (s.toId === accountId && s.fromId === other.id)) && close(s.amount) && near(s.date),
      )
      const knownTxn = ctx.transactions.find((t) => t.accountId === accountId && close(Math.abs(t.amount)) && near(t.date) && t.kind === 'transfer')
      if (knownLoan || knownSettle || knownTxn) {
        flags.push({ rowId: row.id, kind: 'matched', counterpartId: other.id, message: `Matches a ${knownLoan ? 'recorded loan' : knownSettle ? 'recorded repayment' : 'planned transfer'} with ${other.name}.` })
        continue
      }
      flags.push({
        rowId: row.id,
        kind: out ? 'transfer-out' : 'transfer-in',
        counterpartId: other.id,
        message: out
          ? `Money moved to ${other.name} with nothing recorded. If ${other.name} borrowed it, ${other.name} owes ${self?.name ?? 'this account'} this amount.`
          : `Money came in from ${other.name} with nothing recorded. If it was a loan, ${self?.name ?? 'this account'} owes ${other.name}.`,
        proposal: { date: row.date, lenderId, borrowerId, amount: amt, reason: row.description, mode: 'transfer', source: 'statement' },
      })
      continue
    }

    if (row.amount < 0 && self && !self.categories.includes(row.category)) {
      const owner = ctx.accounts.find((a) => a.id !== accountId && !a.archived && a.categories.includes(row.category))
      if (owner) {
        flags.push({
          rowId: row.id,
          kind: 'covered',
          counterpartId: owner.id,
          message: `${row.category} is meant to come from ${owner.name}. ${self.name} covered it, so ${owner.name} owes it back.`,
          proposal: { date: row.date, lenderId: accountId, borrowerId: owner.id, amount: amt, reason: row.description, mode: 'covered', source: 'statement' },
        })
        continue
      }
    }
    flags.push({ rowId: row.id, kind: row.amount < 0 ? 'spending' : 'income', message: row.amount < 0 ? 'Regular spending.' : 'Money in.' })
  }
  return flags
}

export function buildStatement(accountId: string, fileName: string, text: string, ctx: Parameters<typeof analyzeStatement>[2]): LoadedStatement {
  const rows = parseStatementText(text)
  return { accountId, fileName, rows, flags: analyzeStatement(accountId, rows, ctx), loadedAt: new Date().toISOString() }
}

export function sampleStatementCSV(today: string): string {
  const d = (n: number) => {
    const x = new Date(today + 'T12:00:00')
    x.setDate(x.getDate() - n)
    return toISO(x)
  }
  return [
    'Date,Description,Amount',
    `${d(6)},Whole Foods Market,-84.21`,
    `${d(6)},Transfer from Capital One 0937,120.00`,
    `${d(5)},Blue Bottle Coffee,-6.50`,
    `${d(5)},Netflix.com,-15.49`,
    `${d(4)},Transfer from Ally savings 5512,240.00`,
    `${d(4)},Banfield Pet Hospital,-238.70`,
    `${d(3)},Uber trip,-18.40`,
    `${d(3)},Comcast Xfinity internet,-65.00`,
    `${d(2)},Transfer to Revolut vault,-150.00`,
    `${d(2)},Chipotle,-14.85`,
    `${d(1)},Amazon Marketplace,-42.99`,
    `${d(1)},Freelance invoice Studio North,620.00`,
  ].join('\n')
}
