import { CURRENCIES } from './format'

/**
 * Live exchange rates from a free, keyless API that allows browser requests (CORS),
 * so it works from the web build and a desktop webview alike. Rates are per 1 US dollar.
 */
export const RATES_URL = 'https://open.er-api.com/v6/latest/USD'
/** Refresh when the saved rates are older than this. */
export const RATES_MAX_AGE_MS = 4 * 60 * 60 * 1000

export async function fetchLiveRates(fetcher: typeof fetch = fetch): Promise<Record<string, number>> {
  const res = await fetcher(RATES_URL)
  if (!res.ok) throw new Error(`Rates request failed (${res.status})`)
  const body = (await res.json()) as { result?: string; rates?: Record<string, number> }
  if (body.result !== 'success' || !body.rates) throw new Error('Rates service gave no rates')
  const out: Record<string, number> = {}
  for (const code of Object.keys(CURRENCIES)) {
    const v = body.rates[code]
    if (typeof v === 'number' && v > 0) out[code] = v
  }
  if (!out.USD) out.USD = 1
  return out
}

export const ratesStale = (updatedAt: string | null | undefined, now = Date.now()) => !updatedAt || now - Date.parse(updatedAt) > RATES_MAX_AGE_MS

/** "just now", "2h ago", "3 days ago". */
export function ago(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return 'never'
  const mins = Math.round((now - Date.parse(iso)) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const h = Math.round(mins / 60)
  if (h < 48) return `${h}h ago`
  return `${Math.round(h / 24)} days ago`
}
