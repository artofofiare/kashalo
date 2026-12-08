import { describe, expect, it } from 'vitest'
import { detectRecurring, dueLabel, dueWithin, monthlyTotal, nextDue, payeeKey, stepDate, toRemind } from '../bills'
import type { Bill, Transaction } from '../types'

const tx = (date: string, amount: number, description: string, category = 'Subscriptions'): Transaction => ({ id: date + description, date, accountId: 'acc', amount, description, category, kind: amount < 0 ? 'expense' : 'income' })

describe('recurring charges', () => {
  it('normalises payee names', () => {
    expect(payeeKey('NETFLIX.COM 8832 LOS GATOS')).toBe(payeeKey('Netflix.com 1290 los gatos'))
    expect(payeeKey('POS DEBIT Spotify #2231')).toBe('spotify')
  })

  it('spots a monthly subscription and its next date', () => {
    const t = [tx('2026-09-09', -15.49, 'Netflix'), tx('2026-10-09', -15.49, 'Netflix'), tx('2026-11-09', -15.49, 'Netflix')]
    const [s] = detectRecurring(t, [], '2026-12-01')
    expect(s).toMatchObject({ key: 'netflix', cadence: 'monthly', amount: 15.49, nextDate: '2026-12-09', count: 3 })
  })

  it('allows a little drift in amount but not a different price', () => {
    const ok = [tx('2026-09-05', -92, 'Power co'), tx('2026-10-05', -104, 'Power co'), tx('2026-11-05', -99, 'Power co')]
    expect(detectRecurring(ok, [], '2026-12-01')).toHaveLength(1)
    const no = [tx('2026-09-05', -20, 'Corner shop'), tx('2026-10-05', -80, 'Corner shop')]
    expect(detectRecurring(no, [], '2026-12-01')).toHaveLength(0)
  })

  it('ignores irregular payees, income, transfers and stopped subscriptions', () => {
    const t = [
      tx('2026-11-01', -10, 'Cafe'), tx('2026-11-04', -12, 'Cafe'), tx('2026-11-20', -9, 'Cafe'),
      tx('2026-10-01', 3400, 'Payroll', 'Salary'), tx('2026-11-01', 3400, 'Payroll', 'Salary'),
      tx('2026-10-03', -500, 'To savings', 'Transfer'), tx('2026-11-03', -500, 'To savings', 'Transfer'),
      tx('2026-05-02', -9.99, 'Old app'), tx('2026-06-02', -9.99, 'Old app'),
    ]
    expect(detectRecurring(t, [], '2026-12-01')).toEqual([])
  })
})

describe('due dates', () => {
  const bill: Bill = { id: 'b', name: 'Rent', amount: 1200, cadence: 'monthly', nextDate: '2026-10-31', remindDays: 3, source: 'manual' }
  it('steps months without spilling over', () => {
    expect(stepDate('2026-01-31', 'monthly')).toBe('2026-02-28')
    expect(stepDate('2026-12-15', 'quarterly')).toBe('2027-03-15')
    expect(stepDate('2026-12-15', 'weekly')).toBe('2026-12-22')
  })
  it('rolls forward to the next due date', () => {
    expect(nextDue(bill, '2026-12-05')).toBe('2026-12-31')
  })
  it('totals per month and finds what is due', () => {
    const weekly: Bill = { ...bill, id: 'w', amount: 12, cadence: 'weekly', nextDate: '2026-12-03' }
    expect(monthlyTotal([bill, weekly])).toBeCloseTo(1200 + 52)
    expect(dueWithin([bill, weekly], 7, '2026-12-01').map((x) => x.bill.id)).toEqual(['w'])
    expect(toRemind([bill, weekly], '2026-12-29').map((x) => x.bill.id)).toEqual(['b', 'w'])
    expect(toRemind([bill], '2026-12-20')).toEqual([])
    expect(dueLabel('2026-12-01', '2026-12-01').text).toBe('Due today')
    expect(dueLabel('2026-11-29', '2026-12-01').text).toBe('2 days late')
  })
})
