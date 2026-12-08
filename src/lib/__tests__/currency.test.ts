import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_RATES, money, rateBetween, setFormatCurrency, toDisplay } from '../format'

describe('display currency', () => {
  afterEach(() => setFormatCurrency('USD', 1))

  it('works out cross rates from rates per US dollar', () => {
    expect(rateBetween(DEFAULT_RATES, 'USD', 'NGN')).toBe(1550)
    expect(rateBetween(DEFAULT_RATES, 'NGN', 'USD')).toBeCloseTo(1 / 1550)
    expect(rateBetween({ ...DEFAULT_RATES, EUR: 0.5 }, 'EUR', 'GBP')).toBeCloseTo(0.79 / 0.5)
    expect(rateBetween(DEFAULT_RATES, 'USD', 'USD')).toBe(1)
  })

  it('converts stored amounts only when shown', () => {
    setFormatCurrency('EUR', rateBetween(DEFAULT_RATES, 'USD', 'EUR'))
    expect(toDisplay(100)).toBeCloseTo(92)
    expect(money(100)).toContain('92')
    setFormatCurrency('USD', 1)
    expect(money(100)).toBe('$100.00')
  })

  it('ignores a broken rate', () => {
    setFormatCurrency('GBP', 0)
    expect(toDisplay(50)).toBe(50)
  })
})
