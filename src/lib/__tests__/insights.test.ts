import { describe, expect, it } from 'vitest'
import { cashForecast, unusualSpending, weeklyDigest } from '../insights'
import type { Account, Transaction } from '../types'

const tx = (date: string, amount: number, category: string, description = category, kind: Transaction['kind'] = amount > 0 ? 'income' : 'expense', accountId = 'a1'): Transaction =>
  ({ id: `${date}-${description}-${amount}`, date, amount, category, description, kind, accountId } as Transaction)

const acc: Account = { id: 'a1', name: 'Everyday', kind: 'checking', openingBalance: 0 } as Account

describe('unusualSpending', () => {
  it('flags a category well above its usual pace by this day of the month', () => {
    const txns = [
      ...['2026-09', '2026-10', '2026-11'].map((m) => tx(`${m}-05`, -100, 'Transport')),
      tx('2026-12-03', -90, 'Transport'),
      tx('2026-12-05', -80, 'Transport'),
      ...['2026-09', '2026-10', '2026-11'].map((m) => tx(`${m}-04`, -50, 'Groceries')),
      tx('2026-12-04', -52, 'Groceries'),
    ]
    const out = unusualSpending(txns, '2026-12-08')
    expect(out.map((u) => u.category)).toEqual(['Transport'])
    expect(Math.round(out[0].change)).toBe(70)
  })
  it('ignores spending later in past months than today', () => {
    const txns = [tx('2026-11-25', -500, 'Dining'), tx('2026-12-02', -40, 'Dining')]
    expect(unusualSpending(txns, '2026-12-08')).toEqual([])
  })
})

describe('cashForecast', () => {
  it('adds repeating income, takes off bills and daily spend', () => {
    const txns = [tx('2026-11-25', 3000, 'Income', 'Salary')]
    for (let i = 0; i < 60; i += 2) {
      const d = new Date(2026, 11, 8 - i - 1)
      txns.push(tx(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, -20, 'Groceries', `Shop ${i}`))
    }
    const bills = [{ id: 'b', name: 'Rent', amount: 1000, cadence: 'monthly' as const, nextDate: '2026-12-15', remindDays: 3, source: 'manual' as const }]
    const f = cashForecast({ accounts: [acc], transactions: txns, bills }, { a1: 500 }, '2026-12-08', 30)
    expect(f.start).toBe(500)
    expect(f.incomeIn).toBe(3000)
    expect(f.billsOut).toBe(1000)
    expect(f.dailySpend).toBeCloseTo(10, 0)
    expect(f.end).toBeCloseTo(500 + 3000 - 1000 - 30 * f.dailySpend, 2)
    expect(f.low.date).toBe('2026-12-24') // the day before pay lands
    expect(f.points).toHaveLength(31)
  })
})

describe('weeklyDigest', () => {
  it('sums up the week against a usual week', () => {
    const txns = [tx('2026-12-06', -200, 'Dining'), tx('2026-12-07', 1500, 'Income', 'Pay')]
    for (let w = 1; w <= 8; w++) txns.push(tx(new Date(Date.UTC(2026, 11, 2 - 7 * w)).toISOString().slice(0, 10), -100, 'Dining'))
    const items = weeklyDigest({ accounts: [acc], transactions: txns, bills: [], loans: [], limits: [], goals: [], plan: null }, { a1: 0 }, (n) => `£${n.toFixed(0)}`, '2026-12-08')
    expect(items[0].text).toBe('You spent £200 this week, 100% more than a usual week.')
    expect(items[0].tone).toBe('warn')
    expect(items.find((i) => i.key === 'income')?.text).toBe('£1500 came in.')
    expect(items.find((i) => i.key === 'top')?.text).toContain('Dining')
  })
})
