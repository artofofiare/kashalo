import { useState } from 'react'
import { Plus, Pencil, Building2 } from 'lucide-react'
import { byPlan, useStore } from '../lib/store'
import { bucketColor, bucketOfAccount, bucketSummary, guessBucket } from '../lib/plan'
import { balances, loanPositions } from '../lib/finance'
import { money } from '../lib/format'
import { CATEGORIES } from '../lib/categories'
import { PageHeader } from '../components/PageHeader'
import { Modal } from '../components/ui'
import { AmountInput, Field, FieldRow, FormFooter, NotesInput } from '../components/forms'
import type { Account, AccountKind } from '../lib/types'

const KINDS: { value: AccountKind; label: string }[] = [
  { value: 'checking', label: 'Checking / current' },
  { value: 'savings', label: 'Savings' },
  { value: 'wallet', label: 'Mobile wallet' },
  { value: 'investment', label: 'Investment' },
  { value: 'credit', label: 'Credit card' },
  { value: 'cash', label: 'Cash' },
]

function AccountForm({ initial, onDone }: { initial?: Account; onDone: () => void }) {
  const s = useStore()
  const [a, setA] = useState<Omit<Account, 'id'>>(
    initial ?? {
      name: '',
      institution: '',
      kind: 'checking',
      purpose: '',
      categories: [],
      openingBalance: 0,
      aliases: [],
      colorSlot: (s.accounts.length % 6) + 1,
    },
  )
  const up = (p: Partial<Account>) => setA((x) => ({ ...x, ...p }))
  // Every account sits in one bucket of the plan; until picked, follow the best guess.
  const [bucketId, setBucketId] = useState<string | null>(() => (initial ? bucketOfAccount(s.plan, initial.id)?.id ?? null : null))
  const guess = s.plan ? guessBucket(s.plan.buckets, { ...a, id: '' } as Account) : undefined
  const chosen = bucketId ?? guess?.id
  const save = () => {
    if (!a.name.trim()) return
    if (initial) {
      s.checkpoint()
      s.updateAccount(initial.id, a)
      if (chosen) s.assignAccount(initial.id, chosen)
      s.notify(`${a.name} updated`, true)
    } else {
      s.addAccount(a, chosen)
      s.notify(`${a.name} added`, true)
    }
    onDone()
  }
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); save() }}>
      <div className="field-grid">
        <Field label="Name"><input className="input" value={a.name} onChange={(e) => up({ name: e.target.value })} placeholder="e.g. Bills" autoFocus /></Field>
        <Field label="Where it lives"><input className="input" value={a.institution} onChange={(e) => up({ institution: e.target.value })} /></Field>
        <Field label="Type">
          <select className="select" value={a.kind} onChange={(e) => up({ kind: e.target.value as AccountKind })}>
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </Field>
        <Field label="Colour">
          <div className="row" style={{ gap: 6, height: 40 }}>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <button type="button" key={i} onClick={() => up({ colorSlot: i })} aria-label={`Colour ${i}`} style={{ width: 24, height: 24, borderRadius: 99, border: a.colorSlot === i ? '2px solid var(--ink)' : '2px solid transparent', background: `var(--series-${i})`, cursor: 'pointer' }} />
            ))}
          </div>
        </Field>
      </div>
      {s.plan && (
        <Field label="Bucket" help={bucketId ? undefined : 'Picked from its name and purpose. Change it if it belongs elsewhere.'}>
          <div className="row wrap" style={{ gap: 6 }}>
            {s.plan.buckets.map((b) => (
              <button key={b.id} type="button" className={`plan-acct ${chosen === b.id ? 'on' : ''}`} aria-pressed={chosen === b.id} onClick={() => setBucketId(b.id)}>
                <i className="dot" style={{ background: bucketColor(s.plan!, b.id) }} />{b.name}
              </button>
            ))}
          </div>
        </Field>
      )}

      <Field label="Pays for" help="Kash uses this to spot when another account covered one of these costs.">
        <div className="row wrap" style={{ gap: 6 }}>
          {CATEGORIES.filter((c) => !['Salary', 'Side income', 'Transfer'].includes(c)).map((c) => {
            const on = a.categories.includes(c)
            return (
              <button type="button" key={c} className={`plan-acct ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => up({ categories: on ? a.categories.filter((x) => x !== c) : [...a.categories, c] })}>
                {c}
              </button>
            )
          })}
        </div>
      </Field>
      <FieldRow>
        <Field label="Starting balance"><AmountInput value={String(a.openingBalance ?? '')} onChange={(v) => up({ openingBalance: Number(v.replace(/,/g, '')) || 0 })} currency={s.currency} label="Starting balance" /></Field>
        <Field label="Target" help="Optional"><AmountInput value={a.target === undefined ? '' : String(a.target)} onChange={(v) => up({ target: v === '' ? undefined : Number(v.replace(/,/g, '')) })} currency={s.currency} label="Target" /></Field>
      </FieldRow>
      <Field label="Names on statements" help="Comma separated. How this account shows up on other accounts’ statements.">
        <input className="input" value={a.aliases.join(', ')} onChange={(e) => up({ aliases: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="e.g. BILLS ACCT, 4421" />
      </Field>
      <Field label="Notes" counter={`${a.purpose.length}/300`}>
        <NotesInput value={a.purpose} onChange={(v) => up({ purpose: v })} max={300} placeholder="What it’s for and anything Kash should know about it" />
      </Field>
      <FormFooter
        danger={initial && <button type="button" className="btn danger" onClick={() => { s.archiveAccount(initial.id); s.notify(`${initial.name} archived`, true); onDone() }}>Archive</button>}
        secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>}
        primary={<button className="btn primary" disabled={!a.name.trim()}>{initial ? 'Save account' : 'Add account'}</button>}
      />
    </form>
  )
}

export function Accounts() {
  const s = useStore()
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const bal = balances(s)
  const pos = loanPositions(s)
  const live = s.accounts.filter((a) => !a.archived)

  const grouped = byPlan(s) && !!s.plan
  const groups = grouped ? bucketSummary(s.plan!, live, bal, s.incomes) : []

  const card = (a: Account) => {
          const b = bal[a.id]
          const p = pos[a.id] ?? 0
          const pct = a.target ? Math.min(100, (b / a.target) * 100) : null
          return (
            <section key={a.id} className="card acc-card" style={{ ['--c' as string]: `var(--series-${a.colorSlot})` }}>
              <div className="acc-top">
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 8, fontWeight: 500, fontSize: 14 }}><span className="dot" style={{ background: 'var(--c)' }} />{a.name}</div>
                    <div className="small muted row" style={{ gap: 5, marginTop: 2 }}><Building2 size={12} /> {a.institution}</div>
                  </div>
                  <span className="spacer" />
                  <button className="icon-btn" aria-label={`Edit ${a.name}`} onClick={() => setEditing(a)}><Pencil size={14} /></button>
                </div>
                <div className="bal num">{money(b)}</div>
              </div>
              <div className="acc-body">
                <div className="small muted" style={{ minHeight: 40 }}>{a.purpose || 'No purpose set yet.'}</div>
                {pct !== null && (
                  <div>
                    <div className="row tiny faint" style={{ marginBottom: 6 }}>
                      <span>Target {money(a.target!, { cents: false })}</span>
                      <span className="spacer" />
                      <span style={{ color: b >= a.target! ? 'var(--good)' : 'var(--warn)', fontWeight: 500 }}>
                        {b >= a.target! ? 'On target' : `${money(a.target! - b, { cents: false })} short`}
                      </span>
                    </div>
                    <div className="progress"><span style={{ width: `${Math.max(2, pct)}%` }} /></div>
                  </div>
                )}
                <div className="row wrap" style={{ gap: 6, marginTop: 'auto' }}>
                  <span className="badge">{KINDS.find((k) => k.value === a.kind)?.label}</span>
                  {p > 0.005 && <span className="badge good">Owed {money(p)}</span>}
                  {p < -0.005 && <span className="badge warn">Owes {money(-p)}</span>}
                  {Math.abs(p) <= 0.005 && <span className="badge">Square</span>}
                  {a.categories.slice(0, 2).map((c) => <span key={c} className="badge">{c}</span>)}
                  {a.categories.length > 2 && <span className="badge">+{a.categories.length - 2}</span>}
                </div>
              </div>
            </section>
          )
  }

  return (
    <>
      <PageHeader
        title="Accounts"
        sub={grouped ? `${live.length} accounts in ${groups.length} buckets` : `${live.length} accounts across ${new Set(live.map((a) => a.institution.split('·')[0].trim())).size} places`}
        actions={<button className="btn primary" onClick={() => setEditing('new')}><Plus size={15} /> Add account</button>}
      />
      {grouped ? (
        groups.map((g) => (
          <div key={g.bucket.id}>
            <div className="group-head">
              <span className="nm"><span className="dot" style={{ background: g.color }} />{g.bucket.name}</span>
              <span className="meta">{g.bucket.percent}% · {g.bucket.purpose || g.bucket.usedFor.join(', ')}</span>
              <span className="group-figs">
                <span><span className="k">This month</span><span className="num">{money(g.thisMonth, { cents: false })}</span></span>
                <span><span className="k">Total</span><span className="num">{money(g.total, { cents: false })}</span></span>
              </span>
            </div>
            {g.accounts.length ? (
              <div className="grid g-3">{g.accounts.map(card)}</div>
            ) : (
              <div className="small faint" style={{ padding: '4px 2px 8px' }}>No account here yet. Move one in from its edit button.</div>
            )}
          </div>
        ))
      ) : (
        <div className="grid g-3">
          {live.map(card)}
        </div>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'New account' : `Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <AccountForm initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </>
  )
}
