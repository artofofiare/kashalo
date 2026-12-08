import { useState } from 'react'
import { Plus, Pencil, Building2 } from 'lucide-react'
import { byPlan, useStore } from '../lib/store'
import { accountNames, bucketColor, bucketOfAccount, groupAccounts } from '../lib/plan'
import { balances, loanPositions, openLoans, outstanding } from '../lib/finance'
import { money } from '../lib/format'
import { CATEGORIES } from '../lib/categories'
import { PageHeader } from '../components/PageHeader'
import { AccountChip, AskKash, Field, GroupToggle, Modal } from '../components/ui'
import { KTable } from '../components/KTable'
import { Chip } from '@/components/base/badges/chip'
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
  const save = () => {
    if (!a.name.trim()) return
    if (initial) {
      s.checkpoint()
      s.updateAccount(initial.id, a)
      s.notify(`${a.name} updated`, true)
    } else {
      s.addAccount(a)
      s.notify(`${a.name} added`, true)
    }
    onDone()
  }
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="grid g-2" style={{ gap: 12 }}>
        <Field label="Name"><input className="input" value={a.name} onChange={(e) => up({ name: e.target.value })} placeholder="e.g. Bills" autoFocus /></Field>
        <Field label="Where it lives"><input className="input" value={a.institution} onChange={(e) => up({ institution: e.target.value })} /></Field>
        <Field label="Type">
          <select className="select" value={a.kind} onChange={(e) => up({ kind: e.target.value as AccountKind })}>
            {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </Field>
        <Field label="Colour">
          <div className="row" style={{ gap: 6, height: 38 }}>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <button key={i} onClick={() => up({ colorSlot: i })} aria-label={`Colour ${i}`} style={{ width: 24, height: 24, borderRadius: 99, border: a.colorSlot === i ? '2px solid var(--ink)' : '2px solid transparent', background: `var(--series-${i})`, cursor: 'pointer' }} />
            ))}
          </div>
        </Field>
      </div>
      <Field label="What it’s for"><textarea className="textarea" rows={2} value={a.purpose} onChange={(e) => up({ purpose: e.target.value })} /></Field>
      <Field label="Pays for" help="Kash uses this to spot when another account covered one of these costs.">
        <div className="row wrap" style={{ gap: 6 }}>
          {CATEGORIES.filter((c) => !['Salary', 'Side income', 'Transfer'].includes(c)).map((c) => {
            const on = a.categories.includes(c)
            return (
              <button key={c} className={`chip`} style={on ? { borderColor: 'var(--accent)', color: 'var(--accent)', background: 'var(--accent-soft)' } : undefined} onClick={() => up({ categories: on ? a.categories.filter((x) => x !== c) : [...a.categories, c] })}>
                {c}
              </button>
            )
          })}
        </div>
      </Field>
      <div className="grid g-3" style={{ gap: 12 }}>
        <Field label="Starting balance"><input className="input num" type="number" value={a.openingBalance} onChange={(e) => up({ openingBalance: Number(e.target.value) })} /></Field>
        <Field label="Target (optional)"><input className="input num" type="number" value={a.target ?? ''} onChange={(e) => up({ target: e.target.value === '' ? undefined : Number(e.target.value) })} /></Field>
        <Field label="Statement names"><input className="input" value={a.aliases.join(', ')} onChange={(e) => up({ aliases: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} /></Field>
      </div>
      <div className="row">
        {initial && <button className="btn danger ghost" onClick={() => { s.archiveAccount(initial.id); s.notify(`${initial.name} archived`, true); onDone() }}>Archive</button>}
        <span className="spacer" />
        <button className="btn" onClick={onDone}>Cancel</button>
        <button className="btn primary" onClick={save} disabled={!a.name.trim()}>{initial ? 'Save' : 'Add account'}</button>
      </div>
    </div>
  )
}

export function Accounts() {
  const s = useStore()
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const bal = balances(s)
  const pos = loanPositions(s)
  const live = s.accounts.filter((a) => !a.archived)
  const open = openLoans(s.loans)

  const grouped = byPlan(s) && !!s.plan
  const groups = grouped ? groupAccounts(s.plan!, live, bal) : []
  const netWorthTotal = live.reduce((x, a) => x + Math.max(0, bal[a.id] ?? 0), 0)

  // The owes grid follows the grouping: by bucket (loans between accounts in one bucket drop out) or by bank.
  const keyOf = (id: string) => (grouped ? bucketOfAccount(s.plan, id)?.id ?? id : id)
  const keyMatrix: Record<string, Record<string, number>> = {}
  for (const l of open) {
    const [r, c] = [keyOf(l.borrowerId), keyOf(l.lenderId)]
    if (r === c) continue
    keyMatrix[r] ??= {}
    keyMatrix[r][c] = (keyMatrix[r][c] ?? 0) + outstanding(l)
  }
  const keys = [...new Set(open.flatMap((l) => [keyOf(l.borrowerId), keyOf(l.lenderId)]))].filter((k) => keyMatrix[k] || Object.values(keyMatrix).some((row) => row[k]))
  const keyLabel = (k: string) => s.plan?.buckets.find((b) => b.id === k)?.name ?? s.accounts.find((a) => a.id === k)?.name ?? 'Unknown'
  const KeyChip = ({ k }: { k: string }) => {
    const b = grouped ? s.plan!.buckets.find((x) => x.id === k) : undefined
    if (!b) return <AccountChip id={k} />
    return <span className="acc-chip"><span className="dot" style={{ background: bucketColor(s.plan!, b.id) }} />{b.name} <span className="faint" style={{ fontWeight: 400 }}>({accountNames(s.accounts, b.accountIds)})</span></span>
  }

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
                  {!grouped && bucketOfAccount(s.plan, a.id) && <span className="badge" style={{ color: bucketColor(s.plan!, bucketOfAccount(s.plan, a.id)!.id) }}>{bucketOfAccount(s.plan, a.id)!.name}</span>}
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
        sub={grouped ? `${live.length} accounts in ${groups.filter((g) => g.bucket).length} plan buckets` : `${live.length} accounts across ${new Set(live.map((a) => a.institution.split('·')[0].trim())).size} places`}
        actions={<button className="btn primary" onClick={() => setEditing('new')}><Plus size={15} /> Add account</button>}
      />
      <div className="row" style={{ marginBottom: 16, gap: 10 }}>
        <AskKash prompt="Give me a quick rundown of each account: where it is, what it's for and whether it's where it should be." label="Ask Kash for a rundown" />
        <span className="spacer" />
        <GroupToggle />
      </div>

      {grouped ? (
        groups.map((g) => (
          <div key={g.id}>
            <div className="group-head">
              <span className="nm"><span className="dot" style={{ background: g.color }} />{g.name}</span>
              <span className="meta">
                {g.bucket ? `${g.bucket.percent}% of income` : 'Not in your plan yet'}
                {g.bucket?.purpose ? ` · ${g.bucket.purpose}` : ''}
                {netWorthTotal > 0 && g.total > 0 ? ` · ${((g.total / netWorthTotal) * 100).toFixed(0)}% of your money` : ''}
              </span>
              <span className="v num">{money(g.total)}</span>
            </div>
            {g.accounts.length ? (
              <div className="grid g-3">{g.accounts.map(card)}</div>
            ) : (
              <div className="small faint" style={{ padding: '4px 2px 8px' }}>No bank linked yet. <button className="link" onClick={() => s.setPlanSetup('build')}>Pick one in your plan</button></div>
            )}
          </div>
        ))
      ) : (
        <div className="grid g-3">
          {live.map(card)}
        </div>
      )}

      {keys.length > 1 && (
        <section className="card section-gap">
          <div className="card-head">
            <h2 className="card-title">Who owes whom</h2>
            <span className="hint">Rows owe columns · open loans only{grouped ? ' · by plan bucket' : ''}</span>
          </div>
          <KTable
            ariaLabel="Who owes whom"
            rows={keys.map((k) => ({ id: k }))}
            getId={(r) => r.id}
            columns={[
              { id: 'who', header: 'Owes ↓ / to →', cell: (r) => <KeyChip k={r.id} /> },
              ...keys.map((c) => ({
                id: c,
                header: keyLabel(c),
                align: 'right' as const,
                sort: (r: { id: string }) => keyMatrix[r.id]?.[c] ?? 0,
                cell: (r: { id: string }) => {
                  const v = keyMatrix[r.id]?.[c]
                  return r.id === c ? <span className="faint">—</span> : v ? <Chip variant="caption" color="yellow">{money(v)}</Chip> : <span className="faint">·</span>
                },
              })),
            ]}
          />
        </section>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'New account' : `Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <AccountForm initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </>
  )
}
