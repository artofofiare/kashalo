import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { Bot, Building2, Check, ChevronDown, Plus, Search, Store, User } from 'lucide-react'
import { Sheet } from './Sheet'
import { ContactForm } from '../pages/Contacts'
import { useStore } from '../lib/store'
import { CURRENCIES } from '../lib/format'
import type { Contact, ContactKind } from '../lib/types'

/*
  Kashalo's form kit. One look for every form:
  label above (12px, 500, muted), 40px fields with one radius on a soft filled surface,
  a clear focus ring, help or error text below, and a footer with Secondary left of Primary.
*/

export function Field({ label, help, error, counter, children, className }: { label: ReactNode; help?: ReactNode; error?: string; counter?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`field ${error ? 'has-error' : ''} ${className ?? ''}`}>
      <div className="field-top">
        <label>{label}</label>
        {counter && <span className="field-count">{counter}</span>}
      </div>
      {children}
      {error ? <div className="help error">{error}</div> : help ? <div className="help">{help}</div> : null}
    </div>
  )
}

/** Two short fields side by side (Amount + Date, Account + Contact). Stacks on narrow screens. */
export function FieldRow({ children }: { children: ReactNode }) {
  return <div className="field-row">{children}</div>
}

/** A larger notes box that grows with what's typed. */
export function NotesInput({ value, onChange, rows = 3, max, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange' | 'value'> & { value: string; onChange: (v: string) => void; max?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, 260)}px`
  }, [value])
  return <textarea ref={ref} className="textarea" rows={rows} value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} {...rest} />
}

/** Amount with the currency inside the field. Pass currencies to let the person switch. */
export function AmountInput({ value, onChange, currency, currencies, onCurrency, autoFocus, label = 'Amount' }: { value: string; onChange: (v: string) => void; currency: string; currencies?: string[]; onCurrency?: (c: string) => void; autoFocus?: boolean; label?: string }) {
  const sym = CURRENCIES[currency]?.symbol ?? currency
  return (
    <div className="amount-input">
      {currencies && onCurrency && currencies.length > 1 ? (
        <label className="amount-cur">
          <span className="sr-only">Currency</span>
          <select value={currency} onChange={(e) => onCurrency(e.target.value)} aria-label="Currency">
            {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <ChevronDown size={12} aria-hidden />
        </label>
      ) : (
        <span className="amount-cur static">{currency}</span>
      )}
      <span className="amount-sym" aria-hidden>{sym !== currency ? sym : ''}</span>
      <input className="amount-field num" inputMode="decimal" placeholder="0.00" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))} autoFocus={autoFocus} aria-label={label} />
    </div>
  )
}

/** Picks one of the person's real accounts, by the bank's own name. */
export function AccountSelect({ value, onChange, label = 'Account', exclude }: { value: string; onChange: (id: string) => void; label?: string; exclude?: string[] }) {
  const accounts = useStore((s) => s.accounts)
  const live = accounts.filter((a) => !a.archived && !exclude?.includes(a.id))
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {live.map((a) => <option key={a.id} value={a.id}>{a.name}{a.institution ? ` · ${a.institution.split('·')[0].trim()}` : ''}</option>)}
    </select>
  )
}

export const CONTACT_KINDS: { value: ContactKind; label: string; icon: typeof User }[] = [
  { value: 'person', label: 'Person', icon: User },
  { value: 'organisation', label: 'Organisation', icon: Building2 },
  { value: 'customer', label: 'Customer', icon: Store },
  { value: 'bot', label: 'Bot', icon: Bot },
]

export function ContactAvatar({ contact, size = 24 }: { contact?: Contact; size?: number }) {
  if (!contact) return null
  if (contact.avatar) return <img className="contact-av" src={contact.avatar} alt="" style={{ width: size, height: size }} />
  const Icon = CONTACT_KINDS.find((k) => k.value === contact.kind)?.icon ?? User
  const initials = contact.name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  return (
    <span className={`contact-av ${contact.kind}`} style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden>
      {contact.kind === 'person' || contact.kind === 'customer' ? initials : <Icon size={size * 0.5} />}
    </span>
  )
}

/** A searchable contact picker with "+ New contact" right in the list. */
export function ContactSelect({ value, onChange, placeholder = 'Choose a contact', allowNone = true }: { value?: string; onChange: (id: string | undefined) => void; placeholder?: string; allowNone?: boolean }) {
  const contacts = useStore((s) => s.contacts)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const [creating, setCreating] = useState<string | null>(null)
  const chosen = contacts.find((c) => c.id === value)
  const term = q.trim().toLowerCase()
  const hits = useMemo(() => contacts.filter((c) => !term || c.name.toLowerCase().includes(term) || c.email?.toLowerCase().includes(term)).slice(0, 8), [contacts, term])
  const canCreate = term.length > 0 && !contacts.some((c) => c.name.toLowerCase() === term)
  const options = [...hits.map((c) => ({ id: c.id, c })), ...(canCreate ? [{ id: '__new', c: undefined }] : [])]

  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [open])

  const pick = (id: string) => {
    if (id === '__new') setCreating(q.trim())
    else onChange(id)
    setOpen(false)
    setQ('')
  }

  return (
    <div className={`combo ${open ? 'open' : ''}`} ref={box}>
      <button type="button" className="select combo-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => { setOpen(!open); setActive(0) }}>
        {chosen ? <><ContactAvatar contact={chosen} size={20} /><span className="combo-val">{chosen.name}</span></> : <span className="combo-ph">{placeholder}</span>}
      </button>
      {open && (
        <div className="combo-pop" role="listbox">
          <div className="combo-search">
            <Search size={13} />
            <input
              autoFocus
              value={q}
              placeholder="Search or add a name…"
              onChange={(e) => { setQ(e.target.value); setActive(0) }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)) }
                if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
                if (e.key === 'Enter' && options[active]) { e.preventDefault(); pick(options[active].id) }
                if (e.key === 'Escape') { e.preventDefault(); setOpen(false) }
              }}
            />
          </div>
          {allowNone && value && <button type="button" className="combo-opt muted" onClick={() => { onChange(undefined); setOpen(false) }}>No contact</button>}
          {options.map((o, i) =>
            o.c ? (
              <button key={o.id} type="button" role="option" aria-selected={o.id === value} className={`combo-opt ${i === active ? 'active' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => pick(o.id)}>
                <ContactAvatar contact={o.c} size={22} />
                <span className="combo-val">{o.c.name}</span>
                <span className="tiny faint">{CONTACT_KINDS.find((k) => k.value === o.c!.kind)?.label}</span>
                {o.id === value && <Check size={13} />}
              </button>
            ) : (
              <button key="new" type="button" className={`combo-opt add ${i === active ? 'active' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => pick('__new')}>
                <Plus size={14} /> New contact “{q.trim()}”
              </button>
            ),
          )}
          {!options.length && <div className="combo-empty tiny faint">No contacts yet. Type a name to add one.</div>}
        </div>
      )}
      {creating !== null && (
        <Sheet title="New contact" sub="Saved to Contacts and picked here." onClose={() => setCreating(null)}>
          <ContactForm draftName={creating} onDone={(c) => { if (c) onChange(c.id); setCreating(null) }} />
        </Sheet>
      )}
    </div>
  )
}

/** Modal and form footer: destructive on the far left, then Secondary, then Primary on the right. */
export function FormFooter({ danger, secondary, primary }: { danger?: ReactNode; secondary?: ReactNode; primary: ReactNode }) {
  return (
    <div className="form-footer">
      {danger}
      <span className="spacer" />
      {secondary}
      {primary}
    </div>
  )
}

/** A small side sheet to record an amount, e.g. sending less than suggested. */
export function AmountSheet({ title, sub, initial, label = 'Amount sent', primary = 'Save', onSave, onClose }: { title: string; sub?: ReactNode; initial: number; label?: string; primary?: string; onSave: (amount: number, note?: string) => void; onClose: () => void }) {
  const currency = useStore((s) => s.currency)
  const [v, setV] = useState(String(initial))
  const [note, setNote] = useState('')
  const n = Number(v.replace(/,/g, ''))
  return (
    <Sheet title={title} sub={sub} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (n > 0) { onSave(n, note.trim() || undefined); onClose() } }}>
        <Field label={label}><AmountInput value={v} onChange={setV} currency={currency} autoFocus label={label} /></Field>
        <Field label="Notes"><NotesInput value={note} onChange={setNote} max={200} placeholder="Optional" rows={2} /></Field>
        <FormFooter
          secondary={<button type="button" className="btn" onClick={onClose}>Cancel</button>}
          primary={<button className="btn primary" disabled={!(n > 0)}>{primary}</button>}
        />
      </form>
    </Sheet>
  )
}
