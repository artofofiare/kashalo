import { describe, expect, it } from 'vitest'
import { goalStatus, limitStatus, readByDate, readLimitsAndGoals } from '../goals'
import { DEFAULT_RATES } from '../format'
import type { Plan, Transaction } from '../types'

const tx = (date: string, amount: number, category: string, accountId = 'a1'): Transaction => ({ id: date + category + amount, date, accountId, amount, description: category, category, kind: 'expense' })
const plan: Plan = { id: 'p', name: 'Test', createdAt: '2026-01-01', buckets: [{ id: 'ess', name: 'Essentials', percent: 50, purpose: '', usedFor: [], accountIds: ['a1'] }, { id: 'sav', name: 'Savings', percent: 50, purpose: '', usedFor: [], accountIds: ['a2', 'a3'] }] }

describe('spending limits', () => {
  const txns = [tx('2026-12-02', -40, 'Groceries'), tx('2026-12-05', -45, 'Dining'), tx('2026-11-30', -100, 'Groceries'), tx('2026-12-06', -30, 'Groceries', 'a9')]
  it('adds up this month in the categories it covers', () => {
    expect(limitStatus({ id: 'l', category: 'Food', amount: 100 }, txns, plan, '2026-12-08')).toMatchObject({ spent: 115, level: 'over' })
    expect(limitStatus({ id: 'l', category: 'Food', amount: 100, bucketId: 'ess' }, txns, plan, '2026-12-08')).toMatchObject({ spent: 85, level: 'near' })
    expect(limitStatus({ id: 'l', category: 'Groceries', amount: 200 }, txns, plan, '2026-12-08').level).toBe('ok')
  })
})

describe('savings goals', () => {
  it('works out the monthly amount needed', () => {
    const g = goalStatus({ id: 'g', name: 'Laptop', target: 1200, date: '2027-06-08', bucketId: 'sav', createdAt: '2026-12-01' }, { a2: 300, a3: 300 }, plan, '2026-12-08')
    expect(g.saved).toBe(600)
    expect(g.pct).toBe(50)
    expect(g.monthsLeft).toBe(6)
    expect(g.perMonth).toBeCloseTo(100)
  })
})

describe('reading limits and goals from words', () => {
  it('reads dates', () => {
    expect(readByDate('by June 2027', '2026-12-08')).toBe('2027-06-30')
    expect(readByDate('by March', '2026-12-08')).toBe('2027-03-31')
    expect(readByDate('by 2027-02-14')).toBe('2027-02-14')
    expect(readByDate('in 3 months', '2026-12-08')).toBe('2027-03-08')
  })
  it('finds limits and goals in a bucket note, converting currency', () => {
    const r = readLimitsAndGoals('Rent and food. Food ₦155k a month. Cap transport at 30 a month. Goal: new laptop 1,200 by June 2027.', 'USD', DEFAULT_RATES, '2026-12-08')
    expect(r.limits).toEqual([{ category: 'Food', amount: 100 }, { category: 'Transport', amount: 30 }])
    expect(r.goals).toEqual([{ name: 'New laptop', target: 1200, date: '2027-06-30' }])
  })
})
