import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Plus, Search, Wallet } from 'lucide-react'
import { useStore } from '../lib/store'
import { BANK_GROUPS, allBanks, bankOfAccount, monogram, type Bank } from '../lib/banks'
import type { Account } from '../lib/types'

/** Logos come from the bank's own site icon, through a privacy-friendly favicon service. */
const logoUrl = (domain: string) => `https://icons.duckduckgo.com/ip3/${domain}.ico`

// Domains whose icon failed, so the monogram shows straight away next time.
const MISS_KEY = 'kashalo:logo-miss'
const missed = new Set<string>(JSON.parse(typeof localStorage !== 'undefined' ? localStorage.getItem(MISS_KEY) ?? '[]' : '[]'))
const remember = (d: string) => {
  missed.add(d)
  try { localStorage.setItem(MISS_KEY, JSON.stringify([...missed])) } catch { /* storage full or blocked */ }
}

export function useBanks() {
  const custom = useStore((s) => s.banks)
  return useMemo(() => allBanks(custom), [custom])
}

/** The bank's logo, or its initials on its brand colour. */
export function BankLogo({ bank, name, size = 28 }: { bank?: Bank; name?: string; size?: number }) {
  const domain = bank?.domain
  const [ok, setOk] = useState(() => !!domain && !missed.has(domain))
  useEffect(() => setOk(!!domain && !missed.has(domain)), [domain])
  const label = bank?.name ?? name ?? ''
  const style = { width: size, height: size, borderRadius: Math.round(size * 0.3), ['--bank' as string]: bank?.color ?? 'var(--ink-3)', fontSize: Math.max(9, Math.round(size * 0.36)) }
  return (
    <span className={`bank-logo ${ok ? 'img' : ''}`} style={style} aria-hidden>
      {bank?.kind === 'cash' ? <Wallet size={Math.round(size * 0.55)} /> : <span className="mono">{monogram(label)}</span>}
      {ok && domain && (
        <img
          src={logoUrl(domain)}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={(e) => { if ((e.currentTarget as HTMLImageElement).naturalWidth < 8) { remember(domain); setOk(false) } }}
          onError={() => { remember(domain); setOk(false) }}
        />
      )}
    </span>
  )
}

/** An account's bank logo. */
export function AccountLogo({ account, size = 28 }: { account: Pick<Account, 'bankId' | 'institution' | 'name'>; size?: number }) {
  const custom = useStore((s) => s.banks)
  const bank = bankOfAccount(account, custom)
  return <BankLogo bank={bank} name={account.institution || account.name} size={size} />
}

/** Searchable bank list, grouped, with "+ Add bank" for anything missing. */
export function BankSelect({ value, onChange, autoFocus }: { value?: string; onChange: (bank: Bank) => void; autoFocus?: boolean }) {
  const banks = useBanks()
  const addBank = useStore((s) => s.addBank)
  const [open, setOpen] = useState(!!autoFocus && !value)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const chosen = banks.find((b) => b.id === value)
  const term = q.trim().toLowerCase()
  const hits = useMemo(
    () => banks.filter((b) => !term || b.name.toLowerCase().includes(term) || b.aliases.some((a) => a.includes(term)) || b.domain?.includes(term)),
    [banks, term],
  )
  const canAdd = term.length > 1 && !banks.some((b) => b.name.toLowerCase() === term || b.aliases.includes(term) || b.domain?.split('.')[0] === term)
  const flat = [...hits.map((b) => ({ id: b.id, b })), ...(canAdd ? [{ id: '__new', b: undefined }] : [])]

  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [open])

  useEffect(() => {
    if (open) box.current?.querySelector('.combo-opt.active')?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const pick = (id: string) => {
    const bank = id === '__new' ? addBank(q.trim()) : banks.find((b) => b.id === id)!
    onChange(bank)
    setOpen(false)
    setQ('')
  }

  let i = -1
  return (
    <div className={`combo ${open ? 'open' : ''}`} ref={box}>
      <button type="button" className="select combo-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => { setOpen(!open); setActive(0) }}>
        {chosen ? <><BankLogo bank={chosen} size={22} /><span className="combo-val">{chosen.name}</span></> : <span className="combo-ph">Choose your bank or app</span>}
      </button>
      {open && (
        <div className="combo-pop bank-pop" role="listbox">
          <div className="combo-search">
            <Search size={13} />
            <input
              autoFocus
              value={q}
              placeholder="Search banks, apps, exchanges…"
              onChange={(e) => { setQ(e.target.value); setActive(0) }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(flat.length - 1, a + 1)) }
                if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
                if (e.key === 'Enter' && flat[active]) { e.preventDefault(); pick(flat[active].id) }
                if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) }
              }}
            />
          </div>
          {BANK_GROUPS.map((g) => {
            const list = hits.filter((b) => b.group === g)
            if (!list.length) return null
            return (
              <div key={g} role="group" aria-label={g}>
                <div className="combo-group">{g}</div>
                {list.map((b) => {
                  i++
                  const idx = i
                  return (
                    <button key={b.id} type="button" role="option" aria-selected={b.id === value} className={`combo-opt ${idx === active ? 'active' : ''}`} onMouseEnter={() => setActive(idx)} onClick={() => pick(b.id)}>
                      <BankLogo bank={b} size={22} />
                      <span className="combo-val">{b.name}</span>
                      {b.id === value && <Check size={13} />}
                    </button>
                  )
                })}
              </div>
            )
          })}
          {canAdd && (
            <button type="button" className={`combo-opt add ${flat.length - 1 === active ? 'active' : ''}`} onMouseEnter={() => setActive(flat.length - 1)} onClick={() => pick('__new')}>
              <Plus size={14} /> Add bank “{q.trim()}”
            </button>
          )}
          {!flat.length && <div className="combo-empty tiny faint">Type at least two letters to add your bank.</div>}
          {!term && <div className="combo-empty tiny faint">Can’t find yours? Type its name to add it.</div>}
        </div>
      )}
    </div>
  )
}
