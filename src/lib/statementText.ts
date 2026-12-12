/**
 * Turns the loose text of a PDF or photographed statement into "date, description, amount"
 * lines the statement reader already understands.
 *
 * Statement layouts vary, so this reads each line on its own: a date near the start, money
 * amounts anywhere, and the rest is the description. When a line carries a running balance,
 * the change from the line before decides whether the money went out or came in.
 */

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 }
const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?'

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null)
const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y))

/** A date at the start of the line, and where it ends. Day-first for 03/12/2026, as most non-US banks print. */
export function leadingDate(line: string, dayFirst = true): { date: string; end: number } | null {
  const s = line.trimStart()
  const off = line.length - s.length
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/)
  if (m) { const d = iso(+m[1], +m[2], +m[3]); return d ? { date: d, end: off + m[0].length } : null }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/)
  if (m) {
    let [a, b] = [+m[1], +m[2]]
    if (!dayFirst && a <= 12) [a, b] = [b, a]
    if (a > 31 || b > 12) [a, b] = [b, a]
    const d = iso(year(m[3]), b, a)
    return d ? { date: d, end: off + m[0].length } : null
  }
  m = s.match(new RegExp(`^(\\d{1,2})[\\s-]+${MON}[\\s-,]+(\\d{2,4})\\b`, 'i'))
  if (m) { const d = iso(year(m[3]), MONTHS[m[2].toLowerCase().slice(0, 3)], +m[1]); return d ? { date: d, end: off + m[0].length } : null }
  m = s.match(new RegExp(`^${MON}\\s+(\\d{1,2}),?\\s+(\\d{4})\\b`, 'i'))
  if (m) { const d = iso(+m[3], MONTHS[m[1].toLowerCase().slice(0, 3)], +m[2]); return d ? { date: d, end: off + m[0].length } : null }
  return null
}

// 1,234.56 · -45.00 · (45.00) · 45.00 DR · ₦12,000.00 · $3.50. Needs two decimals, so reference numbers don't count.
const AMOUNT = /(?<![\w.])(-)?\(?(?:[$£€₦]\s?)?(\d{1,3}(?:[,\s]\d{3})*|\d+)\.(\d{2})\)?(?:\s?(DR|CR|Dr|Cr)\b)?(?![\w.])/g

interface Amt { value: number; sign: -1 | 1 | 0; start: number; end: number }

function amountsIn(text: string): Amt[] {
  const out: Amt[] = []
  for (const m of text.matchAll(AMOUNT)) {
    const value = Number(`${m[2].replace(/[,\s]/g, '')}.${m[3]}`)
    const neg = !!m[1] || m[0].startsWith('(') || /^dr$/i.test(m[4] ?? '')
    const pos = /^cr$/i.test(m[4] ?? '')
    out.push({ value, sign: neg ? -1 : pos ? 1 : 0, start: m.index!, end: m.index! + m[0].length })
  }
  return out
}

const IN_WORDS = /\b(salary|deposit|received|credit|refund|interest|inflow|reversal|from)\b/i
const round = (n: number) => Math.round(n * 100) / 100

/** Lines of loose statement text → "YYYY-MM-DD, description, amount" lines. */
export function looseLinesToCsv(text: string, dayFirst = true): string {
  const out: string[] = []
  let prevBalance: number | null = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim()
    if (!line) continue
    const d = leadingDate(line, dayFirst)
    if (!d) continue
    let rest = line.slice(d.end)
    // A second date (value date) right after the first is common: drop it.
    const second = leadingDate(rest, dayFirst)
    if (second) rest = rest.slice(second.end)
    const amts = amountsIn(rest)
    if (!amts.length) continue
    // Opening / closing balance lines aren't money moving, but they seed the running balance.
    if (/\b(opening|closing)\s+balance\b|brought forward|carried forward|\bb\/f\b|\bc\/f\b/i.test(rest)) {
      const b = amts[amts.length - 1]
      prevBalance = b.value * (b.sign || 1)
      continue
    }
    const balance = amts.length >= 2 ? amts[amts.length - 1] : null
    const txn = balance ? amts[amts.length - 2] : amts[0]
    let sign: number = txn.sign
    if (balance && prevBalance !== null) {
      const delta = round(balance.value * (balance.sign || 1) - prevBalance)
      if (Math.abs(Math.abs(delta) - txn.value) < 0.011) sign = delta < 0 ? -1 : 1
    }
    if (!sign) sign = IN_WORDS.test(rest) ? 1 : -1
    if (balance) prevBalance = balance.value * (balance.sign || 1)
    let desc = rest
    for (const a of [...amts].reverse()) desc = desc.slice(0, a.start) + ' ' + desc.slice(a.end)
    desc = desc.replace(/\s+/g, ' ').replace(/^[\s|,;:-]+|[\s|,;:-]+$/g, '').replace(/,/g, ' ') || 'Unlabelled'
    out.push(`${d.date}, ${desc}, ${round(sign * txn.value)}`)
  }
  return out.join('\n')
}
