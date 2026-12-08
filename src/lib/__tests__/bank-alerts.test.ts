import { describe, expect, it } from 'vitest'
import { matchAccount, parseAlert, parseAlerts, readDate, splitAlerts, toReviewItems } from '../bankAlerts'
import type { Account } from '../types'

const T = '2026-12-08'
const acc = (id: string, extra: Partial<Account> = {}): Account => ({ id, name: id, institution: '', kind: 'checking', purpose: '', categories: [], openingBalance: 0, aliases: [], colorSlot: 0, ...extra })

describe('parseAlert', () => {
  it('reads a key: value debit alert and leaves the balance alone', () => {
    const a = parseAlert('Debit Alert\nAcct: 01******47\nAmt: NGN5,000.00\nDesc: POS/CORNER SHOP LEKKI\nDate: 07-12-2026 14:22\nAvail Bal: NGN120,500.75', 'USD', T)!
    expect(a.amount).toBe(-5000)
    expect(a.currency).toBe('NGN')
    expect(a.date).toBe('2026-12-07')
    expect(a.description).toBe('POS CORNER SHOP LEKKI')
    expect(a.accountHint).toBe('47')
    expect(a.balanceAfter).toBe(120500.75)
  })

  it('reads one-line structured alerts with CR/DR', () => {
    const a = parseAlert('Acct:****4821 Amt:N250,000.00 CR Desc:SALARY DEC Bal:N300,000.00 Date:01/12/2026', 'NGN', T)!
    expect(a.amount).toBe(250000)
    expect(a.accountHint).toBe('4821')
    expect(a.date).toBe('2026-12-01')
    expect(a.description).toBe('SALARY DEC')
  })

  it('reads sentence alerts', () => {
    const a = parseAlert('You spent £12.40 at Corner Shop on 06/12/2026. Balance £310.20', 'GBP', T)!
    expect(a).toMatchObject({ amount: -12.4, currency: 'GBP', description: 'Corner Shop', date: '2026-12-06' })
    const b = parseAlert('Your account ending 4821 was credited with $1,200.00 on Dec 3 from Example Studio LLC.', 'USD', T)!
    expect(b).toMatchObject({ amount: 1200, currency: 'USD', accountHint: '4821', date: '2026-12-03', description: 'Example Studio LLC' })
  })

  it('needs an amount and a direction', () => {
    expect(parseAlert('Your OTP is 123456', 'USD', T)).toBeNull()
    expect(parseAlert('Hello there', 'USD', T)).toBeNull()
  })
})

describe('splitting and dates', () => {
  it('splits pasted alerts, by blank lines and by one per line', () => {
    expect(splitAlerts('Debit Alert\nAmt: 50\n\nCredit Alert\nAmt: 80')).toHaveLength(2)
    expect(splitAlerts('You spent $4.50 at Cafe\nYou spent $9 at Books')).toHaveLength(2)
    expect(splitAlerts('Debit Alert\nAcct: 1234\nAmt: 50\nCredit Alert\nAcct: 1234\nAmt: 80')).toHaveLength(2)
  })
  it('reads common date shapes', () => {
    expect(readDate('08-Dec-2026', T)).toBe('2026-12-08')
    expect(readDate('on 3rd Dec', T)).toBe('2026-12-03')
    expect(readDate('on 28 Dec', T)).toBe('2025-12-28')
    expect(readDate('12/03/2026', T, true)).toBe('2026-12-03')
    expect(readDate('12/03/2026', T, false)).toBe('2026-03-12')
    expect(readDate('yesterday', T)).toBe('2026-12-07')
  })
  it('drops repeats of the same alert', () => {
    const one = 'Debit Alert\nAmt: NGN5,000.00\nDesc: Data bundle\nDate: 07-12-2026'
    expect(parseAlerts(`${one}\n\n${one}`, 'NGN', T)).toHaveLength(1)
  })
})

describe('review items', () => {
  const accounts = [acc('everyday', { last4: '4821', name: 'Everyday' }), acc('naira', { institution: 'Sample Bank', currency: 'NGN', name: 'Naira wallet' })]
  it('matches the account by digits or bank name', () => {
    expect(matchAccount(parseAlert('Credit: $50 to acct ending 4821', 'USD', T)!, accounts)?.id).toBe('everyday')
    expect(matchAccount(parseAlert('Sample Bank: Debit NGN2,000 for airtime', 'USD', T)!, accounts)?.id).toBe('naira')
  })
  it('converts to the main currency and spots duplicates', () => {
    const alerts = parseAlerts('Sample Bank Debit Alert\nAmt: NGN15,500.00\nDesc: Groceries\nDate: 07-12-2026\n\nYou spent $20.00 at Cafe on 12/07/2026 card ending 4821', 'USD', T)
    const items = toReviewItems(alerts, { accounts, transactions: [{ id: 't1', date: '2026-12-06', amount: -20, accountId: 'everyday' }], main: 'USD', rates: { USD: 1, NGN: 1550 } })
    expect(items[0]).toMatchObject({ accountId: 'naira', amount: -10, original: { amount: 15500, currency: 'NGN' } })
    expect(items[1]).toMatchObject({ accountId: 'everyday', amount: -20, duplicateOf: 't1' })
  })
})
