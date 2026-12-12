import { useMemo } from 'react'
import { useStore } from '../lib/store'
import { allBanks, bankOfAccount, type Bank } from '../lib/banks'
import { BrandIcon } from './Brand'
import { BankLogo } from './BankLogo'

/**
 * The person's own banks (then popular ones) orbiting the Kashalo mark, on two rings that turn
 * in opposite directions. Small dots travel each spoke into the centre: money coming in.
 */
export function BankOrbit() {
  const accounts = useStore((s) => s.accounts)
  const custom = useStore((s) => s.banks)
  const currency = useStore((s) => s.currency)
  const banks = useMemo(() => {
    const mine = accounts.filter((a) => !a.archived).map((a) => bankOfAccount(a, custom)).filter((b): b is Bank => !!b?.domain)
    const all = allBanks(custom).filter((b) => b.domain)
    const local = currency === 'NGN' ? all.filter((b) => b.group === 'Nigeria') : all.filter((b) => b.group !== 'Nigeria')
    const pool = [...mine, ...local, ...all]
    const seen = new Set<string>()
    return pool.filter((b) => (seen.has(b.id) ? false : (seen.add(b.id), true))).slice(0, 9)
  }, [accounts, custom, currency])

  const outer = banks.slice(0, 6)
  const inner = banks.slice(6, 9)
  const ring = (list: Bank[], r: number, size: number, offset: number, cls: string) => (
    <div className={`bo-ring ${cls}`} style={{ ['--r' as string]: `${r}px` }}>
      {list.map((b, i) => {
        const angle = offset + (360 / list.length) * i
        return (
          <div key={b.id} className="bo-spoke" style={{ ['--a' as string]: `${angle}deg`, ['--i' as string]: i }}>
            <span className="bo-dot" />
            <span className="bo-tile" title={b.name}>
              <span className="bo-upright"><BankLogo bank={b} size={size} /></span>
            </span>
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="bo" role="img" aria-label={`Your banks linking into Kashalo: ${banks.map((b) => b.name).join(', ')}`}>
      <div className="bo-track bo-track-outer" />
      <div className="bo-track bo-track-inner" />
      {ring(outer, 96, 26, -90, 'bo-outer')}
      {ring(inner, 60, 20, -30, 'bo-inner')}
      <div className="bo-core">
        <span className="bo-pulse" />
        <span className="bo-pulse bo-pulse-2" />
        <span className="bo-k"><BrandIcon size={34} /></span>
      </div>
    </div>
  )
}
