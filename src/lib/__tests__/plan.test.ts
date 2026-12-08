import { describe, expect, it } from 'vitest'
import { PRESETS, accountLabel, adviseAll, groupAccounts, bucketDebts, bucketPeriod, floorStatus, makePlan, owedBetween, planTotal, recommendPlan, sendAdvice, shareKey, splitIncome } from '../plan'
import type { Account, Income, Loan } from '../types'
import { findAccount } from '../finance'

const acc = (id: string, openingBalance = 0): Account => ({ id, name: id, institution: 'Test bank', kind: 'checking', purpose: '', categories: [], openingBalance, aliases: [], colorSlot: 1 })
const loan = (id: string, lenderId: string, borrowerId: string, amount: number, repaid = 0): Loan => ({ id, date: '2026-11-02', lenderId, borrowerId, amount, repaid, reason: 'Test', mode: 'transfer', status: repaid >= amount ? 'balanced' : 'open', source: 'manual' })

function growthPlan() {
  const p = PRESETS.find((x) => x.id === 'growth-first')!
  return makePlan('Growth first', p.buckets.map((b, i) => ({ ...b, accountIds: [['grow'], ['ess'], ['safe'], ['fun', 'fun2']][i] })))
}

describe('plans', () => {
  it('presets add up to 100%', () => {
    for (const p of PRESETS) expect(planTotal(makePlan(p.name, p.buckets))).toBe(100)
  })

  it('splits an income into shares that add up exactly', () => {
    const plan = growthPlan()
    const shares = splitIncome(plan, 1000.01, 'fun2')
    expect(shares.map((s) => s.amount)).toEqual([500.01, 200, 150, 150])
    expect(shares.reduce((x, s) => x + s.amount, 0)).toBeCloseTo(1000.01, 2)
    // Rewards already lives in the receiving account, so that share is kept, not sent.
    expect(shares[3]).toMatchObject({ status: 'kept', toAccountId: 'fun2' })
    expect(shares[0]).toMatchObject({ status: 'todo', toAccountId: 'grow' })
  })

  it('nets a share against loans between the two accounts', () => {
    const plan = growthPlan()
    const [growth, essentials] = splitIncome(plan, 1000, 'fun')
    // Growth's account owes the receiving account 120: keep that back, send 380.
    const loans = [loan('a', 'fun', 'grow', 120)]
    expect(owedBetween(loans, 'grow', 'fun')).toBe(120)
    expect(sendAdvice(growth, 'fun', loans)).toEqual({ remaining: 500, netted: 120, send: 380 })
    // The receiving account owes Essentials 50: send it along with the share.
    const loans2 = [loan('b', 'ess', 'fun', 50)]
    expect(sendAdvice(essentials, 'fun', loans2)).toEqual({ remaining: 200, netted: -50, send: 250 })
  })

  it('totals each bucket for the month and what is left to send', () => {
    const plan = growthPlan()
    const shares = splitIncome(plan, 1000, 'fun')
    shares[0] = { ...shares[0], status: 'part', sent: 100 }
    const inc: Income = { id: 'i', date: '2026-12-02', accountId: 'fun', amount: 1000, planId: plan.id, shares }
    const rows = bucketPeriod(plan, [inc], '2026-12')
    expect(rows.map((r) => [r.bucket.name, r.share, r.done, r.toSend])).toEqual([
      ['Growth', 500, 100, 400],
      ['Essentials', 200, 0, 200],
      ['Stability', 150, 0, 150],
      ['Rewards', 150, 150, 0],
    ])
  })

  it('groups loans by bucket pair and nets them', () => {
    const plan = growthPlan()
    const loans = [loan('1', 'fun', 'ess', 300, 100), loan('2', 'fun2', 'ess', 50), loan('3', 'ess', 'fun', 40, 40), loan('4', 'grow', 'grow', 10)]
    const [d] = bucketDebts(plan, loans)
    expect(d).toEqual({ fromBucket: 'Essentials', toBucket: 'Rewards', total: 310, left: 250, loans: 3 })
  })

  it('warns when a floor bucket holds less than its months of essentials', () => {
    const plan = growthPlan()
    const stability = plan.buckets[2]
    const ledger = {
      accounts: [acc('safe', 1000)],
      transactions: [{ id: 't', date: '2026-11-20', accountId: 'x', amount: -300, description: 'Rent', category: 'Rent', kind: 'expense' as const }],
      loans: [],
      settlements: [],
    }
    // Baseline is 300 over three months = 100 a month; six months needs 600.
    expect(floorStatus(stability, ledger, '2026-12-08')).toEqual({ need: 600, have: 1000, ok: true })
    expect(floorStatus({ ...stability, floorMonths: 12 }, ledger, '2026-12-08')?.ok).toBe(false)
  })

  it('recommends a plan that adds to 100 and explains each bucket', () => {
    for (const goal of ['grow', 'safe', 'debt'] as const) {
      const b = recommendPlan({ monthlyIncome: 4000, essentials: 1400, goal, bufferMonths: 6 })
      expect(b.reduce((x, y) => x + y.percent, 0)).toBe(100)
      expect(b.every((x) => x.reason && x.percent > 0)).toBe(true)
      expect(b[0]).toMatchObject({ name: 'Essentials', percent: 40 })
    }
    expect(recommendPlan({ monthlyIncome: 4000, essentials: 1400, goal: 'debt', bufferMonths: 3 }).some((x) => x.name === 'Debt payoff')).toBe(true)
  })
})

describe('note lines in the plan style', () => {
  it('reads "Bucket (Account) owes Account N… for …" with a tick, a second currency and bucket names', async () => {
    const { parseNoteLine } = await import('../noteParser')
    const accounts = [acc('Harbor'), acc('Maple'), acc('Summit')]
    const opts = { fx: { currency: 'NGN', rate: 1400 }, buckets: [{ name: 'Growth', accountId: 'Summit' }, { name: 'Rewards', accountId: 'Harbor' }] }

    const paid = parseNoteLine('Rewards (Harbor) owes Maple N14,000 for a birthday gift ✅', accounts, opts)
    expect(paid).toMatchObject({ kind: 'loan', borrowerId: 'Harbor', lenderId: 'Maple', amount: 10, paid: true, reason: 'A birthday gift', original: { amount: 14000, currency: 'NGN', rate: 1400 } })

    const open = parseNoteLine('Rewards owes Growth $165 for a flight 🚧', accounts, opts)
    expect(open).toMatchObject({ kind: 'loan', borrowerId: 'Harbor', lenderId: 'Summit', amount: 165 })
    expect(open && 'paid' in open && open.paid).toBeFalsy()
  })
})

describe('adviseAll', () => {
  it('nets a loan only once across two waiting incomes', () => {
    const plan = makePlan('Test', [{ name: 'Safe', percent: 100, purpose: '', usedFor: [], accountIds: ['safe'] }])
    const loans = [{ id: 'l1', date: '2026-01-01', lenderId: 'main', borrowerId: 'safe', amount: 300, reason: '', status: 'open' as const, mode: 'transfer' as const, repaid: 0 }]
    const mk = (id: string, date: string) => ({ id, date, accountId: 'main', amount: 500, planId: plan.id, shares: splitIncome(plan, 500, 'main') })
    const advice = adviseAll([mk('a', '2026-01-02'), mk('b', '2026-01-03')], loans as never)
    expect(advice.get(shareKey('a', plan.buckets[0].id))?.send).toBe(200)
    expect(advice.get(shareKey('b', plan.buckets[0].id))?.send).toBe(500)
    // Same day: the one logged first is treated as older.
    const same = adviseAll([mk('a', '2026-01-02'), mk('b', '2026-01-02')], loans as never)
    expect(same.get(shareKey('a', plan.buckets[0].id))?.send).toBe(200)
  })
})

describe('grouping accounts by bucket', () => {
  const accs = ['Harbor', 'Maple', 'Summit', 'Cove'].map((n, i) => ({ id: n.toLowerCase(), name: n, institution: '', kind: 'checking', purpose: '', categories: [], openingBalance: 0, aliases: [], colorSlot: i + 1 })) as Account[]
  const plan = makePlan('Test', [
    { name: 'Growth', percent: 60, purpose: '', usedFor: [], accountIds: ['summit', 'harbor'] },
    { name: 'Essentials', percent: 40, purpose: '', usedFor: [], accountIds: ['maple', 'harbor'] },
  ])
  const bal = { harbor: 100, maple: 50, summit: 25, cove: 10 }

  it('puts each account in its first bucket, in plan order, with the rest under Unassigned', () => {
    const g = groupAccounts(plan, accs, bal)
    expect(g.map((x) => [x.name, x.accounts.map((a) => a.id), x.total])).toEqual([
      ['Growth', ['summit', 'harbor'], 125],
      ['Essentials', ['maple'], 50],
      ['Unassigned', ['cove'], 10],
    ])
  })

  it('labels accounts as Bucket (Bank) and finds them back from that label', () => {
    expect(accountLabel(plan, accs[2])).toBe('Growth (Summit)')
    expect(accountLabel(plan, accs[2], false)).toBe('Summit')
    expect(accountLabel(plan, accs[3])).toBe('Cove')
    expect(findAccount(accs, 'Growth (Summit)', plan)?.id).toBe('summit')
    expect(findAccount(accs, 'essentials', plan)?.id).toBe('maple')
  })
})
