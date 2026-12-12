import { AccountLogo } from './BankLogo'
import { useState } from 'react'
import { ArrowLeft, Plus, Sparkles, Wand2, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { PRESETS, applyNotes, autoAssign, essentialsBaseline, makePlan, notesOf, planTotal, readBucketNotes, recommendPlan, type BucketDraft, type Goal } from '../lib/plan'
import { FormFooter, NotesInput } from './forms'
import { monthlyCashflow } from '../lib/finance'
import { CURRENCIES, money } from '../lib/format'
import { MagneticSlider } from './motionKit'
import { Field, Modal } from './ui'
import { BrandIcon } from './Brand'
import type { Plan } from '../lib/types'

type View = 'choose' | 'kash' | 'build'

const blank = (): BucketDraft => ({ name: '', percent: 0, purpose: '', usedFor: [], accountIds: [] })

/** "Choose your plan": presets, build your own, or let Kash suggest one from four answers. */
export function PlanSetup() {
  const view = useStore((s) => s.planSetup)
  return view ? <PlanSetupDialog /> : null
}

function PlanSetupDialog() {
  const s = useStore()
  const view = s.planSetup
  const [drafts, setDrafts] = useState<BucketDraft[]>(() => (s.plan ? s.plan.buckets.map((b) => ({ ...b })) : []))
  const [name, setName] = useState(s.plan?.name ?? 'My plan')
  const close = () => s.setPlanSetup(null)
  const go = (v: View) => s.setPlanSetup(v)
  const usePreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!
    setName(p.name.split(' · ')[0])
    setDrafts(autoAssign(p.buckets.map((b) => ({ ...b, accountIds: [] })), s.accounts))
    go('build')
  }
  const title = view === 'choose' ? 'Choose your plan' : view === 'kash' ? 'Let Kash suggest a plan' : s.plan ? 'Edit your plan' : 'Set up your plan'
  return (
    <Modal title={title} onClose={close}>
      {view === 'choose' && (
        <div className="stack" style={{ gap: 10 }}>
          <p className="small muted" style={{ margin: '-6px 0 6px' }}>Every time money comes in, Kashalo splits it by these percentages and tells you where to send each share.</p>
          {PRESETS.map((p) => (
            <button key={p.id} className="plan-pick" onClick={() => usePreset(p.id)}>
              <span className="plan-pick-bar" aria-hidden>
                {p.buckets.map((b, i) => <i key={b.name} style={{ flex: b.percent, background: `var(--series-${i + 1})` }} />)}
              </span>
              <b>{p.name}</b>
              <span className="small muted">{p.blurb}</span>
              <span className="tiny faint">{p.buckets.map((b) => `${b.name} ${b.percent}%`).join(' · ')}</span>
            </button>
          ))}
          <div className="row" style={{ gap: 8, marginTop: 4 }}>
            <button className="btn" onClick={() => { setName('My plan'); setDrafts([blank(), blank()]); go('build') }}><Plus size={14} /> Build my own</button>
            <button className="btn" onClick={() => go('kash')}><BrandIcon size={15} /> Ask Kash to recommend</button>
          </div>
        </div>
      )}
      {view === 'kash' && <KashQuestions onBack={() => go('choose')} onDone={(d) => { setName('Kash’s plan'); setDrafts(autoAssign(d, s.accounts)); go('build') }} />}
      {view === 'build' && <PlanEditor name={name} setName={setName} drafts={drafts} setDrafts={setDrafts} onBack={() => go('choose')} onSave={close} />}
    </Modal>
  )
}

function KashQuestions({ onBack, onDone }: { onBack: () => void; onDone: (d: BucketDraft[]) => void }) {
  const s = useStore()
  const months = monthlyCashflow(s, 3)
  const avgIncome = Math.round(months.reduce((x, m) => x + m.income, 0) / 3)
  const [income, setIncome] = useState(String(avgIncome || ''))
  const [ess, setEss] = useState(String(Math.round(essentialsBaseline(s.transactions)) || ''))
  const [goal, setGoal] = useState<Goal>('grow')
  const [buffer, setBuffer] = useState('6')
  const [out, setOut] = useState<BucketDraft[] | null>(null)
  const ok = Number(income) > 0 && Number(ess) >= 0
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="field-grid">
        <Field label="1. Monthly income" help={avgIncome ? `Your last 3 months average ${money(avgIncome, { cents: false })}` : undefined}>
          <input className="input" inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} autoFocus />
        </Field>
        <Field label="2. Essentials each month" help="Rent, food, transport, bills">
          <input className="input" inputMode="decimal" value={ess} onChange={(e) => setEss(e.target.value)} />
        </Field>
        <Field label="3. Main goal">
          <select className="select" value={goal} onChange={(e) => setGoal(e.target.value as Goal)}>
            <option value="grow">Grow my money</option>
            <option value="safe">Feel safe first</option>
            <option value="debt">Pay off debt</option>
          </select>
        </Field>
        <Field label="4. Months of safety buffer">
          <input className="input" inputMode="numeric" value={buffer} onChange={(e) => setBuffer(e.target.value)} />
        </Field>
      </div>
      {out && (
        <div className="plan-rec">
          {out.map((b) => (
            <div key={b.name} className="plan-rec-row">
              <span className="num">{b.percent}%</span>
              <div><b>{b.name}</b><div className="small muted">{b.reason}</div></div>
            </div>
          ))}
        </div>
      )}
      <FormFooter
        danger={<button type="button" className="btn ghost" onClick={onBack}><ArrowLeft size={14} /> Back</button>}
        secondary={out ? <button type="button" className="btn" onClick={() => setOut(null)}>Change answers</button> : undefined}
        primary={!out
          ? <button type="button" className="btn primary" disabled={!ok} onClick={() => setOut(recommendPlan({ monthlyIncome: Number(income), essentials: Number(ess), goal, bufferMonths: Number(buffer) }))}><Wand2 size={14} /> Suggest a plan</button>
          : <button type="button" className="btn primary" onClick={() => onDone(out)}>Use this plan</button>}
      />
    </div>
  )
}

/** Common buckets to add with one click, each with a starter note. */
const SUGGESTED: { name: string; notes: string }[] = [
  { name: 'Essentials', notes: 'Running costs of life. Used for rent, food, transport, bills.' },
  { name: 'Growth', notes: 'Money that grows. Used for investments, courses. Split 50 active / 50 pending.' },
  { name: 'Stability', notes: 'Emergency fund. Keep at least 6 months of essentials.' },
  { name: 'Rewards', notes: 'Joy and generosity. Used for trips, gifts, treats.' },
  { name: 'Savings', notes: 'Saving for what’s next. Keep at least 3 months of essentials.' },
  { name: 'Debt payoff', notes: 'Clearing what I owe. Used for loans, cards.' },
  { name: 'Giving', notes: 'Giving back. Used for charity, family support.' },
  { name: 'Tax', notes: 'Set aside for tax. Used for income tax, VAT.' },
  { name: 'Business', notes: 'Running the business. Used for tools, stock, ads.' },
]

/** What Kash read from a bucket's note, as small chips under it. */
function NoteChips({ notes }: { notes: string }) {
  const n = readBucketNotes(notes)
  const chips = [
    n.floorMonths && `Floor: ${n.floorMonths} months of essentials`,
    n.split && `Split: ${n.split.map((x) => `${x.label} ${x.percent}%`).join(' · ')}`,
    n.target && `Target: ${money(n.target, { cents: false })}`,
    n.usedFor.length > 0 && `Used for: ${n.usedFor.join(', ')}`,
  ].filter(Boolean) as string[]
  if (!chips.length) return <div className="note-chips"><span className="tiny faint">Try “Keep 6 months of essentials”, “Split 50 active / 50 pending” or “Target $5,000”.</span></div>
  return (
    <div className="note-chips" aria-label="What Kash understood">
      <Sparkles size={12} className="faint" />
      {chips.map((c) => <span key={c} className="note-chip">{c}</span>)}
    </div>
  )
}

function PlanEditor({ name, setName, drafts, setDrafts, onBack, onSave }: { name: string; setName: (v: string) => void; drafts: BucketDraft[]; setDrafts: React.Dispatch<React.SetStateAction<BucketDraft[]>>; onBack: () => void; onSave: () => void }) {
  const s = useStore()
  const live = s.accounts.filter((a) => !a.archived)
  const total = planTotal({ buckets: drafts.map((d) => ({ ...d, id: '', accountIds: d.accountIds ?? [] })) })
  const left = +(100 - total).toFixed(2)
  const up = (i: number, p: Partial<BucketDraft>) => setDrafts((all) => all.map((d, j) => (j === i ? { ...d, ...p } : d)))
  // The most a bucket can take is whatever the other buckets have left of 100%.
  const room = (i: number) => Math.max(0, +(100 - drafts.reduce((sum, d, j) => (j === i ? sum : sum + (d.percent || 0)), 0)).toFixed(2))
  const setPct = (i: number, v: number) => up(i, { percent: Math.max(0, Math.min(room(i), +v.toFixed(2))) })
  const valid = Math.abs(left) < 0.01 && drafts.length > 0 && drafts.every((d) => d.name.trim() && d.percent > 0)
  const add = (b: { name: string; notes: string }) => setDrafts((all) => [...all, { ...blank(), name: b.name, notes: b.notes, percent: Math.max(0, +(100 - planTotal({ buckets: all.map((d) => ({ ...d, id: '', accountIds: [] })) })).toFixed(2)) }])
  const suggestions = SUGGESTED.filter((x) => !drafts.some((d) => d.name.trim().toLowerCase() === x.name.toLowerCase()))
  const save = () => {
    const next: Plan = makePlan(name.trim() || 'My plan', drafts.map((d) => applyNotes({ ...d, name: d.name.trim(), notes: d.notes ?? notesOf(d, CURRENCIES[s.currency]?.symbol) })))
    if (s.plan) {
      // Keep bucket ids where names match so past incomes still line up.
      next.id = s.plan.id
      next.buckets = next.buckets.map((b) => ({ ...b, id: s.plan!.buckets.find((o) => o.name === b.name)?.id ?? b.id }))
    }
    s.setPlan(next)
    s.notify(`${next.name} saved. New income will split ${next.buckets.map((b) => `${b.percent}%`).join(' / ')}`, true)
    onSave()
  }
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Field label="Plan name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>

      <div className="stack" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="field-top"><label>Buckets</label></span>
          <span className="spacer" />
          <span className={`plan-left-label ${Math.abs(left) < 0.01 ? 'ok' : left < 0 ? 'over' : ''}`}>{Math.abs(left) < 0.01 ? '100% given out' : left > 0 ? `${left}% left to give out` : `${-left}% too much`}</span>
        </div>
        <span className="plan-left-bar" aria-hidden>{drafts.map((d, i) => <i key={i} style={{ width: `${Math.max(0, Math.min(100, d.percent))}%`, background: `var(--series-${(i % 6) + 1})` }} />)}</span>
        <p className="tiny faint" style={{ margin: 0 }}>Each account sits in one bucket, so your balances are already sorted. Tap a bank to move it.</p>
      </div>

      {drafts.map((d, i) => {
        const notes = d.notes ?? notesOf(d, CURRENCIES[s.currency]?.symbol)
        return (
          <div key={i} className="plan-edit">
            <div className="plan-edit-top">
              <i className="vz-swatch" style={{ background: `var(--series-${(i % 6) + 1})` }} />
              <input className="input" placeholder="Bucket name" value={d.name} onChange={(e) => up(i, { name: e.target.value })} aria-label="Bucket name" />
              <label className="plan-pct"><input className="input num" inputMode="decimal" value={d.percent || ''} placeholder="0" onChange={(e) => setPct(i, Number(e.target.value.replace(/[^\d.]/g, '')) || 0)} aria-label={`${d.name || 'Bucket'} percent`} title={`Up to ${room(i)}%`} /><span>%</span></label>
              <button type="button" className="icon-btn" aria-label={`Remove ${d.name || 'bucket'}`} onClick={() => setDrafts((all) => all.filter((_, j) => j !== i))}><X size={15} /></button>
            </div>
            <MagneticSlider value={d.percent} limit={room(i)} onChange={(v) => setPct(i, v)} label={`${d.name || 'Bucket'} share`} color={`var(--series-${(i % 6) + 1})`} />
            <Field label="Notes" counter={`${notes.length}/400`}>
              <NotesInput value={notes} max={400} rows={2} onChange={(v) => up(i, { notes: v })} placeholder="What it’s for, then any rules: “Keep 6 months of essentials. Split 50 active / 50 pending. Target $10,000.”" />
            </Field>
            <NoteChips notes={notes} />
            <div className="plan-accts" role="group" aria-label="Accounts in this bucket">
              <span className="tiny faint">Banks</span>
              {live.map((a) => {
                const on = (d.accountIds ?? []).includes(a.id)
                return (
                  <button key={a.id} type="button" className={`plan-acct ${on ? 'on' : ''}`} aria-pressed={on} title={on ? 'In this bucket' : `Move ${a.name} here`} onClick={() => !on && setDrafts((all) => all.map((x, j) => ({ ...x, accountIds: j === i ? [...(x.accountIds ?? []), a.id] : (x.accountIds ?? []).filter((id) => id !== a.id) })))}>
                    <AccountLogo account={a} size={16} />{a.name}{on && (d.accountIds ?? [])[0] === a.id && (d.accountIds ?? []).length > 1 ? ' · main' : ''}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}

      <div className="bucket-adder" onClick={(e) => { if (e.target === e.currentTarget) add({ name: '', notes: '' }) }}>
        <button type="button" className="bucket-adder-main" onClick={() => add({ name: '', notes: '' })}><Plus size={16} /> Add a bucket</button>
        {suggestions.length > 0 && (
          <div className="bucket-adder-chips">
            <span className="tiny faint">or start from</span>
            {suggestions.map((x) => <button key={x.name} type="button" className="note-chip add" onClick={() => add(x)}><Plus size={11} /> {x.name}</button>)}
          </div>
        )}
      </div>

      <FormFooter
        secondary={<button type="button" className="btn" onClick={onBack}><ArrowLeft size={14} /> Other plans</button>}
        primary={<button type="button" className="btn primary" disabled={!valid} onClick={save} title={valid ? undefined : 'Buckets need a name and must add up to 100%'}>Save plan</button>}
      />
    </div>
  )
}
