import { describe, expect, it } from 'vitest'
import { DEFAULT_RATES, convert, moneyIn, parseMoney } from '../format'

describe('reading amounts in any currency', () => {
  it.each([
    ['₦50k', 50000, 'NGN'],
    ['N50,000', 50000, 'NGN'],
    ['£20', 20, 'GBP'],
    ['€15', 15, 'EUR'],
    ['50 usd', 50, 'USD'],
    ['NGN 5000', 5000, 'NGN'],
    ['20 pounds', 20, 'GBP'],
    ['paid 2.5k naira for lunch', 2500, 'NGN'],
    ['1.2m', 1200000, undefined],
    ['42.50', 42.5, undefined],
  ])('%s', (text, amount, currency) => {
    expect(parseMoney(text)).toMatchObject({ amount, currency })
  })

  it('reads $ as the main currency when it uses a dollar sign', () => {
    expect(parseMoney('$30', 'CAD')?.currency).toBe('CAD')
    expect(parseMoney('$30', 'NGN')?.currency).toBe('USD')
  })

  it('does not mistake words for currency', () => {
    expect(parseMoney('Netflix 15.49')?.currency).toBeUndefined()
    expect(parseMoney('Rent 450')?.currency).toBeUndefined()
  })

  it('converts with the rate used', () => {
    expect(convert(15500, 'NGN', 'USD', DEFAULT_RATES)).toEqual({ amount: 10, rate: 1550 })
    expect(convert(10, 'USD', 'USD', DEFAULT_RATES)).toEqual({ amount: 10, rate: 1 })
    expect(moneyIn(50000, 'NGN')).toBe('₦50,000')
  })
})
