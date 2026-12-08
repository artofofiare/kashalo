import { describe, expect, it } from 'vitest'
import { BANKS, accountWords, bankOfAccount, colourSlotFor, customBank, detectStatementAccount, kindForBank, matchBank, monogram } from '../banks'
import { PRESETS, makePlan, moveAccount, moveImpact, splitIncome } from '../plan'
import type { Account, Income } from '../types'

const acc = (id: string, p: Partial<Account> = {}): Account => ({ id, name: id, institution: '', kind: 'checking', purpose: '', categories: [], openingBalance: 0, aliases: [], colorSlot: 1, ...p })

describe('bank list', () => {
  it('has unique ids and a colour for every bank', () => {
    expect(new Set(BANKS.map((b) => b.id)).size).toBe(BANKS.length)
    for (const b of BANKS) expect(b.color).toMatch(/^#[0-9A-F]{6}$/i)
  })

  it('finds a bank by name, nickname or site, preferring the longest name', () => {
    expect(matchBank('GTB statement Nov.csv')?.id).toBe('gtbank')
    expect(matchBank('guaranty-trust-export')?.id).toBe('gtbank')
    expect(matchBank('Fidelity Bank Plc account statement')?.id).toBe('fidelity-ng')
    expect(matchBank('fidelity brokerage')?.id).toBe('fidelity')
    expect(matchBank('opayweb.com receipt')?.id).toBe('opay')
    expect(matchBank('nothing to see here')).toBeUndefined()
    // Whole words only: "otherwise" is not Wise.
    expect(matchBank('otherwise fine')).toBeUndefined()
  })

  it('reads the bank of older accounts from where they live', () => {
    expect(bankOfAccount({ institution: 'Chase · Total Checking' })?.id).toBe('chase')
    expect(bankOfAccount({ bankId: 'kuda', institution: 'anything' })?.id).toBe('kuda')
    const mine = customBank('bank_1', 'Harbor Credit Union')
    expect(bankOfAccount({ bankId: 'bank_1', institution: '' }, [mine])?.name).toBe('Harbor Credit Union')
  })

  it('picks a palette colour and type from the bank', () => {
    expect(colourSlotFor('#117ACA')).toBe(1) // blue
    expect(colourSlotFor('#1DCF9F')).toBe(3) // green
    expect(colourSlotFor('#F0B90B')).toBe(4) // yellow
    expect(colourSlotFor('#191C1F')).toBe(5) // near black
    expect(kindForBank(BANKS.find((b) => b.id === 'binance')!)).toBe('investment')
    expect(kindForBank(BANKS.find((b) => b.id === 'opay')!)).toBe('wallet')
    expect(monogram('Stanbic IBTC')).toBe('SI')
  })

  it('includes last 4 and bank names in the words statements may use', () => {
    const w = accountWords(acc('a', { name: 'Bills', bankId: 'gtbank', last4: '4421' }))
    expect(w).toEqual(expect.arrayContaining(['bills', '4421', 'gtbank', 'guaranty trust']))
  })
})

describe('which account a statement is from', () => {
  const accounts = [
    acc('bills', { name: 'Bills', bankId: 'gtbank', last4: '4421' }),
    acc('daily', { name: 'Daily', bankId: 'gtbank', last4: '9910' }),
    acc('wallet', { name: 'Wallet', bankId: 'opay' }),
  ]

  it('uses the last 4 digits first', () => {
    expect(detectStatementAccount('statement.csv', 'GTBank account ****4421\nDate,Desc,Amount', accounts)?.id).toBe('bills')
  })

  it('uses the bank when only one account is there', () => {
    expect(detectStatementAccount('opay-dec.csv', 'Date,Desc,Amount', accounts)?.id).toBe('wallet')
  })

  it('asks when it cannot tell', () => {
    // Two accounts at GTBank and nothing else to go on.
    expect(detectStatementAccount('gtbank-dec.csv', 'Date,Desc,Amount', accounts)).toBeUndefined()
    expect(detectStatementAccount('export.csv', 'Date,Desc,Amount', accounts)).toBeUndefined()
  })
})

describe('moving an account between buckets', () => {
  function setup() {
    const p = PRESETS.find((x) => x.id === 'growth-first')!
    const plan = makePlan('Growth first', p.buckets.map((b, i) => ({ ...b, accountIds: [['grow'], ['ess', 'ess2'], ['safe'], ['fun']][i] })))
    const accounts = ['grow', 'ess', 'ess2', 'safe', 'fun'].map((id) => acc(id))
    const bal = { grow: 1000, ess: 400, ess2: 100, safe: 300, fun: 50 }
    // Income landed in "fun": the Essentials share is headed for "ess".
    const income: Income = { id: 'inc1', date: '2026-12-01', accountId: 'fun', amount: 1000, planId: plan.id, shares: splitIncome(plan, 1000, 'fun') }
    return { plan, accounts, bal, incomes: [income] }
  }

  it('moves the account and re-points open shares to the old bucket’s next account', () => {
    const { plan, incomes } = setup()
    const ess = plan.buckets[1].id
    const growth = plan.buckets[0].id
    const out = moveAccount(plan, incomes, 'ess', growth)
    expect(out.plan.buckets[0].accountIds).toEqual(['grow', 'ess'])
    expect(out.plan.buckets[1].accountIds).toEqual(['ess2'])
    expect(out.repointed).toBe(1)
    expect(out.incomes[0].shares.find((s) => s.bucketId === ess)!.toAccountId).toBe('ess2')
    // Every account still sits in exactly one bucket.
    const all = out.plan.buckets.flatMap((b) => b.accountIds)
    expect(new Set(all).size).toBe(all.length)
  })

  it('does nothing when dropped back on its own bucket', () => {
    const { plan, incomes } = setup()
    const out = moveAccount(plan, incomes, 'ess', plan.buckets[1].id)
    expect(out.plan).toBe(plan)
    expect(out.repointed).toBe(0)
  })

  it('works out the impact before anything changes', () => {
    const { plan, accounts, bal, incomes } = setup()
    const rewards = plan.buckets[3].id
    const imp = moveImpact(plan, accounts, bal, incomes, 'safe', rewards)!
    expect(imp.amount).toBe(300)
    expect(imp.from!.bucket.name).toBe(plan.buckets[2].name)
    expect(imp.to.total).toBe(50)
    expect(imp.toAfter).toBe(350)
    expect(imp.fromAfter).toBe(0)
    expect(imp.leavesEmpty).toBe(true)
    expect(imp.becomesMain).toBe(false)
    // Nothing saved yet.
    expect(plan.buckets[2].accountIds).toEqual(['safe'])
  })
})
