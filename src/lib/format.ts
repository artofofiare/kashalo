export const CURRENCIES: Record<string, { symbol: string; locale: string; label: string }> = {
  USD: { symbol: '$', locale: 'en-US', label: 'US dollar' },
  GBP: { symbol: '£', locale: 'en-GB', label: 'British pound' },
  EUR: { symbol: '€', locale: 'de-DE', label: 'Euro' },
  NGN: { symbol: '₦', locale: 'en-NG', label: 'Nigerian naira' },
  CAD: { symbol: '$', locale: 'en-CA', label: 'Canadian dollar' },
  GHS: { symbol: '₵', locale: 'en-GH', label: 'Ghanaian cedi' },
  KES: { symbol: 'KSh', locale: 'en-KE', label: 'Kenyan shilling' },
  ZAR: { symbol: 'R', locale: 'en-ZA', label: 'South African rand' },
}

/** The four currencies you can switch the display to, with flags. */
export const DISPLAY_CURRENCIES = [
  { code: 'USD', flag: '🇺🇸' },
  { code: 'NGN', flag: '🇳🇬' },
  { code: 'EUR', flag: '🇪🇺' },
  { code: 'GBP', flag: '🇬🇧' },
] as const

/** Rough starting rates, per 1 US dollar. Editable in Settings. */
export const DEFAULT_RATES: Record<string, number> = { USD: 1, NGN: 1550, EUR: 0.92, GBP: 0.79 }

let currentCurrency = 'USD'
// Amounts are stored in the main currency; this converts them for display only.
let factor = 1
export const setFormatCurrency = (c: string, convert = 1) => {
  currentCurrency = CURRENCIES[c] ? c : 'USD'
  factor = Number.isFinite(convert) && convert > 0 ? convert : 1
}
export const getFormatCurrency = () => currentCurrency
/** Turns a stored amount into the currency on screen. */
export const toDisplay = (n: number) => n * factor

/** How many `to` per 1 `from`, using rates per US dollar. */
export function rateBetween(rates: Record<string, number>, from: string, to: string) {
  const a = rates[from] ?? DEFAULT_RATES[from]
  const b = rates[to] ?? DEFAULT_RATES[to]
  return a && b ? b / a : 1
}

export function money(n: number, opts: { compact?: boolean; sign?: boolean; cents?: boolean } = {}) {
  const c = CURRENCIES[currentCurrency]
  n = n * factor
  const abs = Math.abs(n)
  let body: string
  if (opts.compact && abs >= 10_000) {
    body = new Intl.NumberFormat(c.locale, { notation: 'compact', maximumFractionDigits: 1 }).format(abs)
  } else {
    const cents = opts.cents ?? abs < 1000
    body = new Intl.NumberFormat(c.locale, {
      minimumFractionDigits: cents ? 2 : 0,
      maximumFractionDigits: cents ? 2 : 0,
    }).format(abs)
  }
  const sign = n < 0 ? '−' : opts.sign && n > 0 ? '+' : ''
  return `${sign}${c.symbol}${body}`
}

export const todayISO = () => toISO(new Date())
export function toISO(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
export function addDays(iso: string, days: number) {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + days)
  return toISO(d)
}
export function prettyDate(iso: string, withYear = false) {
  const d = new Date(iso + 'T12:00:00')
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) })
}
export function monthKey(iso: string) {
  return iso.slice(0, 7)
}
export function monthLabel(key: string) {
  const d = new Date(key + '-15T12:00:00')
  return d.toLocaleDateString(undefined, { month: 'short' })
}
export function daysBetween(a: string, b: string) {
  return Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86_400_000)
}

export const uid = (p = 'id') => `${p}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`

/** Parses "1,200", "1.2k", "$45.50", "₦50,000" into a number. */
export function parseAmount(raw: string): number | null {
  const m = raw.replace(/[,\s]/g, '').match(/-?\d+(?:\.\d+)?(k|m)?/i)
  if (!m) return null
  let n = parseFloat(m[0])
  if (/k$/i.test(m[0])) n *= 1_000
  if (/m$/i.test(m[0])) n *= 1_000_000
  return Number.isFinite(n) ? n : null
}
