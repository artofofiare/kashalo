import { describe, expect, it } from 'vitest'
import { leadingDate, looseLinesToCsv } from '../statementText'
import { parseStatementText } from '../statement'

describe('loose statement text', () => {
  it('reads common date styles', () => {
    expect(leadingDate('03/12/2026 x')?.date).toBe('2026-12-03')
    expect(leadingDate('2026-12-03 x')?.date).toBe('2026-12-03')
    expect(leadingDate('03 Dec 2026 x')?.date).toBe('2026-12-03')
    expect(leadingDate('03-Dec-26 x')?.date).toBe('2026-12-03')
    expect(leadingDate('Dec 3, 2026 x')?.date).toBe('2026-12-03')
    expect(leadingDate('Opening balance 1,000.00')).toBeNull()
  })

  it('uses the running balance to tell money out from money in', () => {
    const text = [
      'Date Description Debit Credit Balance',
      '01/12/2026 Opening balance 1,000.00',
      '02/12/2026 02/12/2026 Transfer to Savings 200.00 800.00',
      '03/12/2026 Salary December 2,500.00 3,300.00',
      '04/12/2026 POS Shoprite Lekki 64.20 3,235.80',
    ].join('\n')
    const csv = looseLinesToCsv(text)
    const rows = parseStatementText(csv)
    expect(rows.map((r) => r.amount)).toEqual([-200, 2500, -64.2])
    expect(rows[0].description).toContain('Transfer to Savings')
  })

  it('honours DR / CR and minus signs without a balance', () => {
    const csv = looseLinesToCsv('05/12/2026 Netflix 15.99 DR\n06/12/2026 Refund 20.00 CR\n07/12/2026 Uber -12.50')
    expect(parseStatementText(csv).map((r) => r.amount)).toEqual([-15.99, 20, -12.5])
  })
})
