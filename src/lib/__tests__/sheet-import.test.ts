import { describe, expect, it } from 'vitest'
import { guessFields, headerRow, readCsv, readSheetXml, toDate, toEntries } from '../sheetImport'

describe('spreadsheet import', () => {
  it('finds the header and guesses columns', () => {
    const g = readCsv('Statement for Everyday\nDate,Narration,Debit,Credit,Balance\n07/12/2026,Corner Shop,12.40,,300\n06/12/2026,Salary,,1000,312.40')
    const h = headerRow(g)
    expect(h).toBe(1)
    const f = guessFields(g[h])
    expect(f).toEqual(['date', 'description', 'out', 'in', 'skip'])
    const { rows, skipped } = toEntries(g, h, f)
    expect(skipped).toBe(0)
    expect(rows).toEqual([
      { date: '2026-12-07', description: 'Corner Shop', amount: -12.4, category: expect.any(String) },
      { date: '2026-12-06', description: 'Salary', amount: 1000, category: expect.any(String) },
    ])
  })
  it('reads signed amounts, brackets and Excel day numbers', () => {
    expect(toDate('46362')).toBe('2026-12-06')
    expect(toDate('12/06/2026', false)).toBe('2026-12-06')
    const { rows } = toEntries([['Date', 'Desc', 'Amount'], ['2026-12-01', 'Rent', '(950.00)'], ['2026-12-02', 'Refund', '20']], 0, ['date', 'description', 'amount'])
    expect(rows.map((r) => r.amount)).toEqual([-950, 20])
  })
  it('reads sheet XML with shared strings', () => {
    const xml = '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>Amount</t></is></c></row><row r="2"><c r="A2"><v>46363</v></c><c r="C2"><v>-4.5</v></c></row></sheetData>'
    expect(readSheetXml(xml, ['Date', 'Details'])).toEqual([['Date', 'Details', 'Amount'], ['46363', '', '-4.5']])
  })
})
