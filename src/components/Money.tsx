import { useEffect, useState } from 'react'
import NumberFlow, { continuous } from '@number-flow/react'
import { CURRENCIES, getFormatCurrency, toDisplay } from '../lib/format'

export interface MoneyOpts { compact?: boolean; sign?: boolean; cents?: boolean }

/**
 * An amount whose digits roll smoothly when it changes (NumberFlow). Same rules as `money()`:
 * stored amounts are shown in the display currency, cents below 1,000, compact from 10,000.
 * Screen readers get the plain number; reduced motion turns the roll off.
 */
export function Money({ value, compact, sign, cents, className, intro }: MoneyOpts & { value: number; className?: string; intro?: boolean }) {
  // With `intro`, headline figures roll up from zero the first time they appear.
  const [ready, setReady] = useState(!intro)
  useEffect(() => { if (!ready) { const t = setTimeout(() => setReady(true), 120); return () => clearTimeout(t) } }, [ready])
  const code = getFormatCurrency()
  const c = CURRENCIES[code] ?? CURRENCIES.USD
  const n = ready ? toDisplay(value) : 0
  const abs = Math.abs(n)
  const short = !!compact && abs >= 10_000
  const withCents = !short && (cents ?? abs < 1000)
  const prefix = `${n < 0 ? '−' : sign && n > 0 ? '+' : ''}${c.symbol}`
  return (
    <NumberFlow
      className={`money-flow ${className ?? ''}`}
      value={abs}
      locales={c.locale}
      prefix={prefix}
      format={short ? { notation: 'compact', maximumFractionDigits: 1 } : { minimumFractionDigits: withCents ? 2 : 0, maximumFractionDigits: withCents ? 2 : 0 }}
      plugins={[continuous]}
      transformTiming={{ duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
      spinTiming={{ duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
      opacityTiming={{ duration: 350, easing: 'ease-out' }}
      willChange
    />
  )
}
