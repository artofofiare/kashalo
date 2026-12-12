import { useState } from 'react'
import { Flag, Gauge, Plus, Sparkles } from 'lucide-react'
import { useStore } from '../lib/store'
import { balances } from '../lib/finance'
import { bucketColor } from '../lib/plan'
import { LIMIT_CATEGORIES, goalStatus, goalTargets, limitStatus, readLimitsAndGoals } from '../lib/goals'
import { money, prettyDate, todayISO } from '../lib/format'
import type { Goal, Limit } from '../lib/types'
import { Empty, Modal } from './ui'
import { AmountInput, Field, FieldRow, FormFooter, useMoneyField } from './forms'

function LimitForm({ initial, onDone }: { initial?: Limit; onDone: () => void }) {
  const s = useStore()
  const [category, setCategory] = useState(initial?.category ?? 'Food')
  const [bucketId, setBucketId] = useState(initial?.bucketId ?? '')
  const m = useMoneyField({ amount: initial?.amount })
  const ok = m.inMain > 0
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (!ok) return; s.setLimit({ id: initial?.id, category, amount: +m.inMain.toFixed(2), bucketId: bucketId || undefined }); s.notify(`${category} limit saved`, true); onDone() }}>
      <FieldRow>
        <Field label="Category">
          <select className="select" value={category} onChange={(e) => setCategory(e.target.value)} autoFocus={!initial}>
            {LIMIT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Each month" help={m.help}><AmountInput value={m.amount} onChange={m.setAmount} currency={m.currency} currencies={m.currencies} onCurrency={m.setCurrency} label="Monthly limit" /></Field>
      </FieldRow>
      {s.plan && (
        <Field label="Inside bucket" help="Only spending from this bucket’s accounts counts. Leave it on Any to count all.">
          <select className="select" value={bucketId} onChange={(e) => setBucketId(e.target.value)}>
            <option value="">Any bucket</option>
            {s.plan.buckets.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </Field>
      )}
      <FormFooter
        danger={initial && <button type="button" className="btn danger" onClick={() => { s.removeLimit(initial.id); onDone() }}>Remove</button>}
        secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>}
        primary={<button className="btn primary" disabled={!ok}>{initial ? 'Save limit' : 'Add limit'}</button>}
      />
    </form>
  )
}

function GoalForm({ initial, onDone }: { initial?: Goal; onDone: () => void }) {
  const s = useStore()
  const [name, setName] = useState(initial?.name ?? '')
  const m = useMoneyField({ amount: initial?.target })
  const [date, setDate] = useState(initial?.date ?? `${Number(todayISO().slice(0, 4)) + 1}${todayISO().slice(4)}`)
  const targets = goalTargets(s.plan, s.accounts)
  const [link, setLink] = useState(initial?.accountId ? `a:${initial.accountId}` : initial?.bucketId ? `b:${initial.bucketId}` : targets[0]?.value ?? '')
  const ok = name.trim() && m.inMain > 0 && date
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => {
      e.preventDefault()
      if (!ok) return
      s.setGoal({ id: initial?.id, name: name.trim(), target: +m.inMain.toFixed(2), date, accountId: link.startsWith('a:') ? link.slice(2) : undefined, bucketId: link.startsWith('b:') ? link.slice(2) : undefined })
      s.notify(`${name.trim()} goal saved`, true)
      onDone()
    }}>
      <Field label="What for"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. New laptop" autoFocus={!initial} /></Field>
      <FieldRow>
        <Field label="Target" help={m.help}><AmountInput value={m.amount} onChange={m.setAmount} currency={m.currency} currencies={m.currencies} onCurrency={m.setCurrency} label="Target" /></Field>
        <Field label="By"><input className="input" type="date" value={date} min={todayISO()} onChange={(e) => setDate(e.target.value)} /></Field>
      </FieldRow>
      <Field label="Saved in" help="Progress follows this balance.">
        <select className="select" value={link} onChange={(e) => setLink(e.target.value)}>
          {targets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </Field>
      <FormFooter
        danger={initial && <button type="button" className="btn danger" onClick={() => { s.removeGoal(initial.id); onDone() }}>Remove</button>}
        secondary={<button type="button" className="btn" onClick={onDone}>Cancel</button>}
        primary={<button className="btn primary" disabled={!ok}>{initial ? 'Save goal' : 'Add goal'}</button>}
      />
    </form>
  )
}

/** Limits and goals that Kash can read from the buckets' notes, not added yet. */
export function useNoteSuggestions() {
  const s = useStore()
  if (!s.plan) return { limits: [], goals: [] }
  const out = { limits: [] as Omit<Limit, 'id'>[], goals: [] as Omit<Goal, 'id' | 'createdAt'>[] }
  for (const b of s.plan.buckets) {
    if (!b.notes?.trim()) continue
    const r = readLimitsAndGoals(b.notes, s.currency, s.rates)
    for (const l of r.limits) if (!s.limits.some((x) => x.category === l.category && (x.bucketId ?? '') === b.id)) out.limits.push({ ...l, bucketId: b.id })
    for (const g of r.goals) if (!s.goals.some((x) => x.name.toLowerCase() === g.name.toLowerCase())) out.goals.push({ ...g, bucketId: b.id })
  }
  return out
}

export function LimitsAndGoals() {
  const s = useStore()
  const [edit, setEdit] = useState<{ kind: 'limit'; item?: Limit } | { kind: 'goal'; item?: Goal } | null>(null)
  const bal = balances(s)
  const found = useNoteSuggestions()
  const foundCount = found.limits.length + found.goals.length
  const addFound = () => {
    for (const l of found.limits) s.setLimit(l)
    for (const g of found.goals) s.setGoal(g)
    s.notify(`Added ${foundCount} from your bucket notes`, true)
  }

  return (
    <div className="grid g-2 section-gap" style={{ alignItems: 'start' }}>
      <section className="card">
        <div className="card-head" style={{ alignItems: 'center' }}>
          <h2 className="card-title"><Gauge size={15} className="title-ic" />Spending limits</h2>
          <span className="spacer" />
          <button className="btn sm" onClick={() => setEdit({ kind: 'limit' })}><Plus size={13} /> Limit</button>
        </div>
        {s.limits.length === 0 ? (
          <Empty title="No limits yet">Cap a category each month, like Food at 150k. You’ll hear at 80% and 100%.</Empty>
        ) : (
          <div className="lg-list">
            {s.limits.map((l) => {
              const st = limitStatus(l, s.transactions, s.plan)
              const bucket = s.plan?.buckets.find((b) => b.id === l.bucketId)
              return (
                <button key={l.id} className={`lg-row ${st.level}`} onClick={() => setEdit({ kind: 'limit', item: l })}>
                  <span className="lg-top">
                    <b>{l.category}</b>
                    {bucket && <span className="tiny faint lg-bucket"><i className="dot" style={{ background: bucketColor(s.plan!, bucket.id) }} />{bucket.name}</span>}
                    <span className="spacer" />
                    <span className="num small">{money(st.spent, { cents: false })} <span className="faint">of {money(l.amount, { cents: false })}</span></span>
                  </span>
                  <span className="lg-bar"><span style={{ ['--w' as string]: `${Math.min(100, st.pct)}%` }} /></span>
                  <span className="tiny lg-note">
                    {st.level === 'over' ? `${money(-st.left, { cents: false })} over this month` : st.level === 'near' ? `${Math.round(st.pct)}% used · ${money(st.left, { cents: false })} left` : st.pace > l.amount ? `At this pace you’ll go over by ${money(st.pace - l.amount, { cents: false })}` : `${money(st.left, { cents: false })} left this month`}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head" style={{ alignItems: 'center' }}>
          <h2 className="card-title"><Flag size={15} className="title-ic" />Savings goals</h2>
          <span className="spacer" />
          <button className="btn sm" onClick={() => setEdit({ kind: 'goal' })}><Plus size={13} /> Goal</button>
        </div>
        {s.goals.length === 0 ? (
          <Empty title="No goals yet">Save for something by a date. Kash works out what to put aside each month.</Empty>
        ) : (
          <div className="lg-list">
            {s.goals.map((g) => {
              const st = goalStatus(g, bal, s.plan)
              return (
                <button key={g.id} className={`lg-row goal ${st.done ? 'done' : st.late ? 'over' : ''}`} onClick={() => setEdit({ kind: 'goal', item: g })}>
                  <span className="lg-top">
                    <b>{g.name}</b>
                    <span className="tiny faint">by {prettyDate(g.date, true)}</span>
                    <span className="spacer" />
                    <span className="num small">{money(st.saved, { cents: false })} <span className="faint">of {money(g.target, { cents: false })}</span></span>
                  </span>
                  <span className="lg-bar"><span style={{ ['--w' as string]: `${Math.max(2, Math.min(100, st.pct))}%` }} /></span>
                  <span className="tiny lg-note">{st.done ? 'Reached. Nicely done.' : st.late ? `Past the date, ${money(st.remaining, { cents: false })} to go` : `Put aside ${money(st.perMonth, { cents: false })} a month for ${st.monthsLeft} month${st.monthsLeft === 1 ? '' : 's'}`}</span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {foundCount > 0 && (
        <div className="lg-found">
          <Sparkles size={14} />
          <span>Kash found {found.limits.map((l) => `a ${l.category} limit`).concat(found.goals.map((g) => `a “${g.name}” goal`)).join(', ')} in your bucket notes.</span>
          <span className="spacer" />
          <button className="btn sm primary" onClick={addFound}>Add {foundCount === 1 ? 'it' : 'them'}</button>
        </div>
      )}

      {edit && (
        <Modal title={edit.kind === 'limit' ? (edit.item ? 'Edit limit' : 'New spending limit') : edit.item ? 'Edit goal' : 'New savings goal'} onClose={() => setEdit(null)}>
          {edit.kind === 'limit' ? <LimitForm initial={edit.item} onDone={() => setEdit(null)} /> : <GoalForm initial={edit.item} onDone={() => setEdit(null)} />}
        </Modal>
      )}
    </div>
  )
}
