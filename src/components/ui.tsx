import { SegPill } from './motion'
import { AccountLogo } from './BankLogo'
import { Sheet } from './Sheet'
import { useEffect, useState, type ReactNode } from 'react'
import { Sparkles, LayoutGrid, List } from 'lucide-react'
import { byPlan, labelOf, useStore } from '../lib/store'
import { bucketColor, bucketOfAccount } from '../lib/plan'
import { useChat } from '../ai/chat'
import type { EntrySource } from '../lib/types'
import { Chip } from '@/components/base/badges/chip'

/** Names accounts the way money is grouped: "Bucket (Bank)" once there is a plan. */
export function useAccountName() {
  const accounts = useStore((s) => s.accounts)
  const plan = useStore((s) => s.plan)
  return (id: string) => labelOf({ accounts, plan }, id)
}

export function AccountChip({ id, muted }: { id: string; muted?: boolean }) {
  const acc = useStore((s) => s.accounts.find((a) => a.id === id))
  const plan = useStore((s) => s.plan)
  const grouped = useStore(byPlan)
  if (!acc) return <span className="faint">Unknown</span>
  const bucket = grouped ? bucketOfAccount(plan, acc.id) : undefined
  return (
    <span className="acc-chip" style={muted ? { fontWeight: 500 } : undefined}>
      {bucket && plan ? <span className="dot" style={{ background: bucketColor(plan, bucket.id) }} /> : <AccountLogo account={acc} size={16} />}
      {bucket ? <>{bucket.name} <span className="acc-chip-bank"><AccountLogo account={acc} size={14} />{acc.name}</span></> : acc.name}
    </span>
  )
}


/** Forms open in a side sheet; `Modal` is kept as the name the pages already use. */
export function Modal({ title, sub, onClose, children }: { title: string; sub?: ReactNode; onClose: () => void; children: ReactNode }) {
  return <Sheet title={title} sub={sub} onClose={onClose}>{children}</Sheet>
}

export { Field } from './forms'

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
<SegPill />
      {options.map((o) => (
        <button key={o.value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)} role="tab" aria-selected={o.value === value}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="display">{title}</div>
      {children}
    </div>
  )
}

const SOURCE_LABEL: Record<EntrySource, string> = {
  manual: 'Manual',
  note: 'Note',
  statement: 'Statement',
  assistant: 'Kash',
  sample: 'Sample',
  alert: 'Bank alert',
  import: 'Import',
  bank: 'Bank',
}
export function SourceBadge({ source }: { source: EntrySource }) {
  const color = source === 'assistant' ? 'purple' : source === 'note' ? 'blue' : source === 'statement' ? 'yellow' : 'soft'
  return <Chip variant="caption" color={color}>{SOURCE_LABEL[source]}</Chip>
}

/** A small "Ask Kash" link that sends a prompt to the assistant panel. */
export function AskKash({ prompt, label = 'Ask Kash' }: { prompt: string; label?: string }) {
  const send = useChat((s) => s.send)
  return (
    <button className="ask-inline" onClick={() => send(prompt)}>
      <Sparkles size={14} /> {label}
    </button>
  )
}

/** Reads the live CSS colour tokens so SVG charts follow the theme. */
export function useThemeColors() {
  const theme = useStore((s) => s.theme)
  const [colors, setColors] = useState<Record<string, string>>({})
  useEffect(() => {
    const read = () => {
      const cs = getComputedStyle(document.documentElement)
      const get = (n: string) => cs.getPropertyValue(n).trim()
      setColors({
        ink: get('--ink'),
        ink2: get('--ink-2'),
        ink3: get('--ink-3'),
        line: get('--line'),
        surface: get('--surface'),
        accent: get('--accent'),
        brass: get('--brass'),
        good: get('--good'),
        bad: get('--bad'),
        ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`s${i}`, get(`--series-${i}`)])),
      })
    }
    read()
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', read)
    const obs = new MutationObserver(read)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      mq.removeEventListener('change', read)
      obs.disconnect()
    }
  }, [theme])
  return colors
}

/** Which way a section shows its items, remembered per section. */
export function useView(key: string, fallback: 'list' | 'cards' = 'list') {
  const v = useStore((s) => s.views?.[key]) ?? fallback
  const setView = useStore((s) => s.setView)
  return [v, (next: 'list' | 'cards') => setView(key, next)] as const
}

/** One icon that flips a section between a list and cards. */
export function ViewToggle({ value, onChange }: { value: 'list' | 'cards'; onChange: (v: 'list' | 'cards') => void }) {
  const next = value === 'list' ? 'cards' : 'list'
  return (
    <button type="button" className="icon-btn view-toggle" onClick={() => onChange(next)} aria-label={`Show as ${next}`} title={`Show as ${next}`}>
      {value === 'list' ? <LayoutGrid size={16} /> : <List size={16} />}
    </button>
  )
}
