import { describe, expect, it } from 'vitest'
import { SAMPLE_ACCOUNTS } from '../sampleData'
import { parseNoteLine } from '../noteParser'
import { applySettlement, cumulativeSpending, dailySpending, pairwiseTransfers, simplifiedTransfers, loanPositions, type Ledger } from '../finance'
import { analyzeStatement, parseStatementText, sampleStatementCSV } from '../statement'
import type { Loan } from '../types'

const acc = SAMPLE_ACCOUNTS
const loan = (id: string, lenderId: string, borrowerId: string, amount: number, date = '2026-12-01'): Loan => ({
  id, date, lenderId, borrowerId, amount, repaid: 0, reason: id, mode: 'transfer', status: 'open', source: 'manual',
})

describe('note parser', () => {
  it('reads arrows as lender -> borrower', () => {
    const e = parseNoteLine('Bills -> Everyday 120 for groceries', acc)
    expect(e).toMatchObject({ kind: 'loan', lenderId: 'acc_bills', borrowerId: 'acc_everyday', amount: 120, reason: 'Groceries' })
  })
  it('reads "borrowed from"', () => {
    const e = parseNoteLine('Everyday borrowed 60 from Travel & Goals for concert tickets', acc)
    expect(e).toMatchObject({ kind: 'loan', lenderId: 'acc_goals', borrowerId: 'acc_everyday', amount: 60 })
  })
  it('reads "took from ... to"', () => {
    const e = parseNoteLine('2026-12-03 Took 1.2k from Emergency Fund to Everyday for the vet (Milo)', acc)
    expect(e).toMatchObject({ kind: 'loan', lenderId: 'acc_emergency', borrowerId: 'acc_everyday', amount: 1200, date: '2026-12-03' })
  })
  it('reads covered costs', () => {
    const e = parseNoteLine('Bills paid 18.99 for Everyday (Amazon order on wrong card)', acc)
    expect(e).toMatchObject({ kind: 'loan', mode: 'covered', lenderId: 'acc_bills', borrowerId: 'acc_everyday', amount: 18.99, reason: 'Amazon order on wrong card' })
  })
  it('reads repayments', () => {
    expect(parseNoteLine('Sent 120 Everyday -> Bills', acc)).toMatchObject({ kind: 'repayment', fromId: 'acc_everyday', toId: 'acc_bills', amount: 120 })
  })
  it('flags unclear lines', () => {
    expect(parseNoteLine('lunch with Sam', acc)).toMatchObject({ kind: 'unclear' })
    expect(parseNoteLine('# comment', acc)).toBeNull()
  })
})

describe('balancing', () => {
  const loans = [loan('a', 'acc_bills', 'acc_everyday', 120), loan('b', 'acc_everyday', 'acc_bills', 20), loan('c', 'acc_emergency', 'acc_everyday', 300)]
  it('nets pairs in both directions', () => {
    const t = pairwiseTransfers(loans)
    expect(t).toContainEqual(expect.objectContaining({ fromId: 'acc_everyday', toId: 'acc_bills', amount: 100 }))
    expect(t).toContainEqual(expect.objectContaining({ fromId: 'acc_everyday', toId: 'acc_emergency', amount: 300 }))
  })
  it('simplified transfers square every account', () => {
    const ledger: Ledger = { accounts: acc, transactions: [], loans, settlements: [] }
    const t = simplifiedTransfers(ledger)
    const pos = loanPositions(ledger)
    for (const x of t) {
      pos[x.fromId] += x.amount
      pos[x.toId] -= x.amount
    }
    expect(Object.values(pos).every((v) => Math.abs(v) < 0.01)).toBe(true)
  })
  it('a full net repayment closes both directions', () => {
    const r = applySettlement(loans, 'acc_everyday', 'acc_bills', 100)
    expect(r.loans.filter((l) => ['a', 'b'].includes(l.id)).every((l) => l.status === 'balanced')).toBe(true)
  })
  it('a partial repayment pays the oldest loan first', () => {
    const r = applySettlement([loan('x', 'acc_emergency', 'acc_everyday', 100, '2026-11-01'), loan('y', 'acc_emergency', 'acc_everyday', 100, '2026-11-05')], 'acc_everyday', 'acc_emergency', 130)
    expect(r.loans.find((l) => l.id === 'x')).toMatchObject({ status: 'balanced', repaid: 100 })
    expect(r.loans.find((l) => l.id === 'y')).toMatchObject({ status: 'open', repaid: 30 })
  })
})

describe('statements', () => {
  it('parses debit/credit columns', () => {
    const rows = parseStatementText('Date,Details,Debit,Credit\n03/12/2026,Coffee,4.50,\n03/12/2026,Refund,,10')
    expect(rows.map((r) => r.amount)).toEqual([-4.5, 10])
  })
  it('flags unrecorded transfers and covered costs', () => {
    const rows = parseStatementText(sampleStatementCSV('2026-12-07'))
    const flags = analyzeStatement('acc_everyday', rows, { accounts: acc, loans: [], settlements: [], transactions: [] })
    const kinds = flags.map((f) => f.kind)
    expect(kinds.filter((k) => k === 'transfer-in').length).toBe(2)
    expect(kinds).toContain('transfer-out')
    expect(kinds.filter((k) => k === 'covered').length).toBe(2) // Netflix + internet belong to Bills
  })
})

describe('spending series', () => {
  const ledger = (tx: { date: string; amount: number; kind?: 'expense' | 'transfer' | 'income' }[]): Ledger => ({
    accounts: acc,
    loans: [],
    settlements: [],
    transactions: tx.map((t, i) => ({ id: `t${i}`, accountId: acc[0].id, description: 'x', category: 'Food', kind: t.kind ?? 'expense', ...t })),
  })
  it('sums spending per day and skips transfers and income', () => {
    const d = dailySpending(ledger([
      { date: '2026-12-02', amount: -10 },
      { date: '2026-12-02', amount: -5 },
      { date: '2026-12-03', amount: -40, kind: 'transfer' },
      { date: '2026-12-04', amount: 100, kind: 'income' },
    ]), '2026-12')
    expect(d).toHaveLength(31)
    expect(d[1]).toBe(15)
    expect(d[2]).toBe(0)
  })
  it('runs this month up to today next to last month', () => {
    const { data, prevKey } = cumulativeSpending(ledger([
      { date: '2026-11-01', amount: -20 },
      { date: '2026-12-01', amount: -7 },
      { date: '2026-12-03', amount: -3 },
    ]), '2026-12-03')
    expect(prevKey).toBe('2026-11')
    expect(data[2]).toMatchObject({ day: 3, current: 10, previous: 20 })
    expect(data[3].current).toBeUndefined()
    expect(data[30].previous).toBeUndefined()
  })
})

import { attachmentNote, describeFile, formatSize, guessAccount } from '../attachments'

describe('chat attachments', () => {
  it('treats CSV and text exports as statements, other files as plain attachments', () => {
    expect(describeFile({ name: 'chase-dec.CSV', size: 10 }).kind).toBe('statement')
    expect(describeFile({ name: 'export', size: 10, type: 'text/csv' }).kind).toBe('statement')
    expect(describeFile({ name: 'receipt.png', size: 10, type: 'image/png' }).kind).toBe('file')
  })
  it('guesses the account from the file name', () => {
    expect(guessAccount('everyday_december.csv', acc)?.id).toBe('acc_everyday')
    expect(guessAccount('bills-2026.csv', acc)?.id).toBe('acc_bills')
    expect(guessAccount('random.csv', acc)).toBeUndefined()
  })
  it('names attachments without their contents', () => {
    expect(formatSize(2048)).toBe('2.0 KB')
    const note = attachmentNote([describeFile({ name: 'a.csv', size: 2048 }), describeFile({ name: 'b.pdf', size: 3 * 1024 * 1024 })], [{ name: 'a.csv', account: 'Everyday', lines: 12 }])
    expect(note).toBe('[Attached: a.csv (2.0 KB, loaded as the Everyday statement, 12 lines); b.pdf (3.0 MB)]')
  })
})

import { appendNoteLine } from '../noteParser'

describe('voice notes', () => {
  it('appends a dated line at the end of the note', () => {
    expect(appendNoteLine('# Money moves\nBills -> Everyday 120\n\n', '  Everyday   borrowed 60 from Travel ', '2026-12-08')).toBe(
      '# Money moves\nBills -> Everyday 120\n2026-12-08 Everyday borrowed 60 from Travel\n',
    )
    expect(appendNoteLine('', 'Sent 120 Everyday -> Bills', '2026-12-08')).toBe('2026-12-08 Sent 120 Everyday -> Bills\n')
    expect(appendNoteLine('a', '   ', '2026-12-08')).toBe('a')
  })
  it('reads the dated voice line like a typed one', () => {
    const e = parseNoteLine('2026-12-08 Bills -> Everyday 20 for lunch', acc)
    expect(e).toMatchObject({ kind: 'loan', lenderId: 'acc_bills', borrowerId: 'acc_everyday', amount: 20, date: '2026-12-08' })
  })
})

describe('weekday spending', () => {
  it('averages spending per weekday over the window and skips transfers', async () => {
    const { weekdaySpending } = await import('../finance')
    const ledger = {
      accounts: [],
      loans: [],
      settlements: [],
      transactions: [
        { id: 'a', date: '2026-12-07', accountId: 'x', amount: -70, description: '', category: 'Dining', kind: 'expense' },
        { id: 'b', date: '2026-11-30', accountId: 'x', amount: -14, description: '', category: 'Dining', kind: 'expense' },
        { id: 'c', date: '2026-12-07', accountId: 'x', amount: -500, description: '', category: 'Transfer', kind: 'transfer' },
        { id: 'd', date: '2026-12-08', accountId: 'x', amount: 900, description: '', category: 'Salary', kind: 'income' },
      ],
    } as unknown as Parameters<typeof weekdaySpending>[0]
    const out = weekdaySpending(ledger, 2, '2026-12-13')
    // 2026-12-07 and 2026-11-30 are Mondays: (70 + 14) / 2 Mondays
    expect(out[0].average).toBe(42)
    expect(out[0].activeDays).toBe(2)
    expect(out[1].average).toBe(0)
    expect(out.reduce((x, d) => x + d.days, 0)).toBe(14)
  })
})
