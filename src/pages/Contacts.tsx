import { useMemo, useState } from 'react'
import { ImagePlus, Mail, Pencil, Phone, Plus, Search, Trash2 } from 'lucide-react'
import { useStore } from '../lib/store'
import { money } from '../lib/format'
import { contactTotals } from '../lib/contacts'
import { PageHeader } from '../components/PageHeader'
import { Empty, Modal, ViewToggle, useView } from '../components/ui'
import { CONTACT_KINDS, ContactAvatar, Field, FieldRow, FormFooter } from '../components/forms'
import type { Contact, ContactKind } from '../lib/types'

/** Shrinks a picked image to a small square data URL so it can live in local storage. */
function toAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const size = 96
      const c = document.createElement('canvas')
      c.width = size
      c.height = size
      const s = Math.min(img.width, img.height)
      c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = reject
    img.src = url
  })
}

export function ContactForm({ initial, draftName, onDone }: { initial?: Contact; draftName?: string; onDone: (c?: Contact) => void }) {
  const s = useStore()
  const [c, setC] = useState<Omit<Contact, 'id'>>(initial ?? { name: draftName ?? '', kind: 'person' })
  const up = (p: Partial<Contact>) => setC((x) => ({ ...x, ...p }))
  const valid = c.name.trim().length > 0 && (!c.email || /.+@.+\..+/.test(c.email))
  const save = () => {
    if (!valid) return
    if (initial) {
      s.updateContact(initial.id, c)
      s.notify(`${c.name} updated`, true)
      onDone({ ...initial, ...c })
    } else {
      const made = s.addContact(c)
      s.notify(`${made.name} added to contacts`, true)
      onDone(made)
    }
  }
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="row" style={{ gap: 14 }}>
        <label className="avatar-pick" title="Add a picture">
          {c.avatar ? <img src={c.avatar} alt="" /> : <ImagePlus size={18} />}
          <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) up({ avatar: await toAvatar(f) }) }} />
        </label>
        <Field label="Name" className="grow">
          <input className="input" value={c.name} onChange={(e) => up({ name: e.target.value })} placeholder="e.g. Northwind Studio" autoFocus />
        </Field>
      </div>
      <Field label="Type">
        <div className="kind-pick" role="radiogroup">
          {CONTACT_KINDS.map((k) => (
            <button key={k.value} type="button" role="radio" aria-checked={c.kind === k.value} className={c.kind === k.value ? 'on' : ''} onClick={() => up({ kind: k.value as ContactKind })}>
              <k.icon size={14} /> {k.label}
            </button>
          ))}
        </div>
      </Field>
      <FieldRow>
        <Field label="Phone"><input className="input" type="tel" value={c.phone ?? ''} onChange={(e) => up({ phone: e.target.value || undefined })} placeholder="Optional" /></Field>
        <Field label="Email" error={c.email && !/.+@.+\..+/.test(c.email) ? 'That doesn’t look like an email yet.' : undefined}>
          <input className="input" type="email" value={c.email ?? ''} onChange={(e) => up({ email: e.target.value || undefined })} placeholder="Optional" />
        </Field>
      </FieldRow>
      <FormFooter
        danger={initial && <button type="button" className="btn danger" onClick={() => { s.removeContact(initial.id); s.notify(`${initial.name} removed`, true); onDone() }}><Trash2 size={14} /> Remove</button>}
        secondary={c.avatar ? <button type="button" className="btn ghost" onClick={() => up({ avatar: undefined })}>Remove picture</button> : <button type="button" className="btn" onClick={() => onDone()}>Cancel</button>}
        primary={<button className="btn primary" disabled={!valid}>{initial ? 'Save contact' : 'Add contact'}</button>}
      />
    </form>
  )
}

/** Contacts: the people, organisations, customers and bots money comes from or goes to. */
export function Contacts() {
  const s = useStore()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<ContactKind | 'all'>('all')
  const [editing, setEditing] = useState<Contact | 'new' | null>(null)
  const [view, setView] = useView('contacts', 'cards')
  const totals = useMemo(() => contactTotals(s.transactions), [s.transactions])
  const term = q.trim().toLowerCase()
  const list = s.contacts
    .filter((c) => kind === 'all' || c.kind === kind)
    .filter((c) => !term || [c.name, c.email, c.phone].some((x) => x?.toLowerCase().includes(term)))
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <>
      <PageHeader
        title="Contacts"
        sub={s.contacts.length === 1 ? "1 contact" : `${s.contacts.length} contacts · people, organisations, customers and bots`}
        actions={<button className="btn primary" onClick={() => setEditing('new')}><Plus size={15} /> New contact</button>}
      />
      <div className="row" style={{ gap: 10, marginBottom: 16, alignItems: 'flex-start' }}>
       <div className="row wrap" style={{ gap: 10, flex: 1, minWidth: 0 }}>
        <label className="search" style={{ flex: '0 1 280px' }}>
          <Search size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search contacts" aria-label="Search contacts" />
        </label>
        <div className="kind-pick">
          <button type="button" className={kind === 'all' ? 'on' : ''} onClick={() => setKind('all')}>All</button>
          {CONTACT_KINDS.map((k) => <button key={k.value} type="button" className={kind === k.value ? 'on' : ''} onClick={() => setKind(k.value)}><k.icon size={13} /> {k.label}</button>)}
        </div>
       </div>
        <ViewToggle value={view} onChange={setView} />
      </div>

      {list.length === 0 ? (
        <section className="card">
          <Empty title={s.contacts.length ? 'No one matches' : 'No contacts yet'}>
            {s.contacts.length ? null : 'Add who pays you and who you pay. Then pick them when you log income or spending.'}
          </Empty>
        </section>
      ) : view === 'list' ? (
        <section className="card list-card" role="list">
          {list.map((c) => {
            const t = totals[c.id]
            return (
              <div key={c.id} className="lrow" role="listitem" onClick={() => setEditing(c)}>
                <ContactAvatar contact={c} size={34} />
                <span className="lrow-main">
                  <span className="lrow-name">{c.name}</span>
                  <span className="lrow-sub">{CONTACT_KINDS.find((k) => k.value === c.kind)?.label}</span>
                </span>
                <span className="lrow-sub lrow-hide">{c.phone || c.email || 'No phone or email'}</span>
                <span className="lrow-end num">
                  {t?.in ? <span className="amount-pos">{money(t.in, { cents: false })} in</span> : null}
                  {t?.out ? <span className="faint">{money(t.out, { cents: false })} out</span> : null}
                  {!t && <span className="faint">No entries</span>}
                </span>
                <button className="icon-btn" aria-label={`Edit ${c.name}`} onClick={(e) => { e.stopPropagation(); setEditing(c) }}><Pencil size={14} /></button>
              </div>
            )
          })}
        </section>
      ) : (
        <div className="grid g-3">
          {list.map((c) => {
            const t = totals[c.id]
            const kindLabel = CONTACT_KINDS.find((k) => k.value === c.kind)?.label
            return (
              <section key={c.id} className="card contact-card">
                <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                  <ContactAvatar contact={c} size={40} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 500 }}>{c.name}</div>
                    <div className="tiny faint">{kindLabel}</div>
                  </div>
                  <button className="icon-btn" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}><Pencil size={14} /></button>
                </div>
                <div className="stack small muted" style={{ gap: 4 }}>
                  {c.phone && <a className="row" style={{ gap: 6 }} href={`tel:${c.phone}`}><Phone size={12} /> {c.phone}</a>}
                  {c.email && <a className="row" style={{ gap: 6 }} href={`mailto:${c.email}`}><Mail size={12} /> {c.email}</a>}
                  {!c.phone && !c.email && <span className="faint">No phone or email</span>}
                </div>
                <div className="contact-foot tiny">
                  {t ? (
                    <>
                      {t.in > 0 && <span className="amount-pos">{money(t.in, { cents: false })} in</span>}
                      {t.out > 0 && <span>{money(t.out, { cents: false })} out</span>}
                      <span className="faint">{t.n} entr{t.n === 1 ? 'y' : 'ies'}</span>
                    </>
                  ) : (
                    <span className="faint">No entries yet</span>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'New contact' : `Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <ContactForm initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </>
  )
}
