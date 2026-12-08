import { useEffect, useState, type ReactNode } from 'react'
import { X, Sparkles } from 'lucide-react'
import { byPlan, labelOf, useStore } from '../lib/store'
import { bucketColor, bucketOfAccount } from '../lib/plan'
import { useChat } from '../ai/chat'
import type { EntrySource } from '../lib/types'
import { Chip } from '@/components/base/badges/chip'

/** Names accounts the way the person groups money: "Bucket (Bank)" by plan, or the bank alone. */
export function useAccountName() {
  const accounts = useStore((s) => s.accounts)
  const plan = useStore((s) => s.plan)
  const groupBy = useStore((s) => s.groupBy)
  return (id: string) => labelOf({ accounts, plan, groupBy }, id)
}

export function AccountChip({ id, muted }: { id: string; muted?: boolean }) {
  const acc = useStore((s) => s.accounts.find((a) => a.id === id))
  const plan = useStore((s) => s.plan)
  const grouped = useStore(byPlan)
  if (!acc) return <span className="faint">Unknown</span>
  const bucket = grouped ? bucketOfAccount(plan, acc.id) : undefined
  return (
    <span className="acc-chip" style={muted ? { fontWeight: 500 } : undefined}>
      <span className="dot" style={{ background: bucket && plan ? bucketColor(plan, bucket.id) : `var(--series-${acc.colorSlot})` }} />
      {bucket ? <>{bucket.name} <span className="faint" style={{ fontWeight: 400 }}>({acc.name})</span></> : acc.name}
    </span>
  )
}

/** Switch between grouping money by plan bucket or by bank. Hidden until there is a plan. */
export function GroupToggle() {
  const plan = useStore((s) => s.plan)
  const groupBy = useStore((s) => s.groupBy)
  const setGroupBy = useStore((s) => s.setGroupBy)
  if (!plan) return null
  return <Seg<'plan' | 'bank'> value={groupBy} onChange={setGroupBy} options={[{ value: 'plan', label: 'By plan' }, { value: 'bank', label: 'By bank' }]} />
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={title}>
        <div className="row" style={{ marginBottom: 4 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div style={{ marginTop: 16 }}>{children}</div>
      </div>
    </div>
  )
}

export function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {help && <div className="help">{help}</div>}
    </div>
  )
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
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
