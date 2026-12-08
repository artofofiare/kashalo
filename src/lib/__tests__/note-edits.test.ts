import { describe, expect, it } from 'vitest'
import { applyNoteEdit, parseNote } from '../noteParser'
import { loanFlow } from '../../components/viz/LoanFlow'
import type { Account, Loan } from '../types'

const acc = (id: string, name: string): Account => ({ id, name, institution: 'Sample Bank', kind: 'checking', purpose: '', categories: [], openingBalance: 0, aliases: [], colorSlot: 1 })
const accounts = [acc('a', 'Bills'), acc('b', 'Everyday'), acc('c', 'Travel')]

describe('note line edits', () => {
  it('marks whether a line gave its own date', () => {
    const [x, y] = parseNote('2026-12-01 Bills -> Everyday 20 for lunch\nBills -> Everyday 30 for taxi', accounts)
    expect(x.kind === 'loan' && x.dated).toBe(true)
    expect(y.kind === 'loan' && y.dated).toBe(false)
  })

  it('lays a correction over what was read', () => {
    const text = 'Bills -> Everyday 30 for taxi'
    const [e] = parseNote(text, accounts)
    const [fixed] = parseNote(text, accounts, { edits: { [e.fingerprint]: { amount: 45, lenderId: 'c', date: '2026-11-30', contactId: 'k1' } } })
    expect(fixed).toMatchObject({ kind: 'loan', amount: 45, lenderId: 'c', borrowerId: 'b', date: '2026-11-30', dated: true, contactId: 'k1', edited: true })
  })

  it('turns an unclear line into a loan once it has accounts and an amount', () => {
    const [u] = parseNote('lent some money for the trip', accounts)
    expect(u.kind).toBe('unclear')
    const fixed = applyNoteEdit(u, { amount: 25, lenderId: 'a', borrowerId: 'c' })
    expect(fixed).toMatchObject({ kind: 'loan', amount: 25, lenderId: 'a', borrowerId: 'c' })
  })

  it('can flip a line into a repayment', () => {
    const [e] = parseNote('Bills -> Everyday 30 for taxi', accounts)
    expect(applyNoteEdit(e, { kind: 'repayment' })).toMatchObject({ kind: 'repayment', fromId: 'b', toId: 'a' })
  })
})

describe('loan flow chart data', () => {
  it('counts borrowed by date borrowed and paid back by date paid', () => {
    const loans: Loan[] = [
      { id: '1', date: '2026-12-01', lenderId: 'a', borrowerId: 'b', amount: 50, repaid: 50, reason: '', mode: 'transfer', status: 'balanced', balancedAt: '2026-12-08', source: 'sample' },
      { id: '2', date: '2026-12-02', lenderId: 'a', borrowerId: 'b', amount: 20, repaid: 0, reason: '', mode: 'transfer', status: 'open', source: 'sample' },
    ]
    const rows = loanFlow(loans, 2, '2026-12-09')
    expect(rows.map((r) => [r.key, r.borrowed, r.paid])).toEqual([['2026-11-30', 70, 0], ['2026-12-07', 0, 50]])
  })
})
