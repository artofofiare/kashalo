import { useState } from 'react'
import { ArrowLeft, Plus, Sparkles, Trash2, Wand2 } from 'lucide-react'
import { useStore } from '../lib/store'
import { PRESETS, autoAssign, essentialsBaseline, makePlan, planTotal, recommendPlan, type BucketDraft, type Goal } from '../lib/plan'
import { monthlyCashflow } from '../lib/finance'
import { money } from '../lib/format'
import { Field, Modal } from './ui'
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
            <button className="btn" onClick={() => go('kash')}><Sparkles size={14} /> Ask Kash to recommend</button>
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
      <div className="grid g-2" style={{ gap: 12 }}>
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
      <div className="row" style={{ gap: 8 }}>
        <button className="btn ghost" onClick={onBack}><ArrowLeft size={14} /> Back</button>
        <span className="spacer" />
        {!out ? (
          <button className="btn primary" disabled={!ok} onClick={() => setOut(recommendPlan({ monthlyIncome: Number(income), essentials: Number(ess), goal, bufferMonths: Number(buffer) }))}><Wand2 size={14} /> Suggest a plan</button>
        ) : (
          <>
            <button className="btn" onClick={() => setOut(null)}>Change answers</button>
            <button className="btn primary" onClick={() => onDone(out)}>Use this plan</button>
          </>
        )}
      </div>
    </div>
  )
}

function PlanEditor({ name, setName, drafts, setDrafts, onBack, onSave }: { name: string; setName: (v: string) => void; drafts: BucketDraft[]; setDrafts: React.Dispatch<React.SetStateAction<BucketDraft[]>>; onBack: () => void; onSave: () => void }) {
  const s = useStore()
  const live = s.accounts.filter((a) => !a.archived)
  const total = planTotal({ buckets: drafts.map((d) => ({ ...d, id: '', accountIds: d.accountIds ?? [] })) })
  const left = +(100 - total).toFixed(2)
  const up = (i: number, p: Partial<BucketDraft>) => setDrafts((all) => all.map((d, j) => (j === i ? { ...d, ...p } : d)))
  const valid = Math.abs(left) < 0.01 && drafts.every((d) => d.name.trim() && d.percent > 0)
  const save = () => {
    const next: Plan = makePlan(name.trim() || 'My plan', drafts.map((d) => ({ ...d, name: d.name.trim() })))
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
    <div className="stack" style={{ gap: 12 }}>
      <Field label="Plan name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className={`plan-left ${Math.abs(left) < 0.01 ? 'ok' : left < 0 ? 'over' : ''}`}>
        <span className="plan-left-bar" aria-hidden>{drafts.map((d, i) => <i key={i} style={{ width: `${Math.max(0, d.percent)}%`, background: `var(--series-${(i % 6) + 1})` }} />)}</span>
        <span className="small">{Math.abs(left) < 0.01 ? 'Adds up to 100%' : left > 0 ? `${left}% left to give out` : `${-left}% too much`}</span>
      </div>
      <p className="tiny faint" style={{ margin: 0 }}>Each account sits in one bucket, so your balances are already sorted. Tap a bank to move it.</p>
      {drafts.map((d, i) => (
        <div key={i} className="plan-edit">
          <div className="row" style={{ gap: 8 }}>
            <input className="input" style={{ flex: 1 }} placeholder="Bucket name, e.g. Essentials" value={d.name} onChange={(e) => up(i, { name: e.target.value })} aria-label="Bucket name" />
            <label className="plan-pct"><input className="input" inputMode="decimal" value={d.percent || ''} onChange={(e) => up(i, { percent: Number(e.target.value) || 0 })} aria-label={`${d.name || 'Bucket'} percent`} /><span>%</span></label>
            <button className="icon-btn" aria-label="Remove bucket" onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
          </div>
          <div className="plan-fields">
            <label className="plan-field"><span className="tiny faint">What it’s for</span>
              <input className="input" placeholder="e.g. Living costs" value={d.purpose} onChange={(e) => up(i, { purpose: e.target.value })} />
            </label>
            <label className="plan-field"><span className="tiny faint">Used for (commas)</span>
              <input className="input" placeholder="rent, food, internet" value={d.usedFor.join(', ')} onChange={(e) => up(i, { usedFor: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />
            </label>
          </div>
          <div className="plan-accts" role="group" aria-label="Accounts that hold this bucket">
            <span className="tiny faint">Held in</span>
            {live.map((a) => {
              const on = (d.accountIds ?? []).includes(a.id)
              return (
                <button key={a.id} type="button" className={`plan-acct ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => !on && setDrafts((all) => all.map((x, j) => ({ ...x, accountIds: j === i ? [...(x.accountIds ?? []), a.id] : (x.accountIds ?? []).filter((id) => id !== a.id) })))}>
                  <i className="dot" style={{ background: `var(--series-${a.colorSlot})` }} />{a.name}{on && (d.accountIds ?? [])[0] === a.id && (d.accountIds ?? []).length > 1 ? ' · main' : ''}
                </button>
              )
            })}
          </div>
          <div className="row tiny faint" style={{ gap: 12, flexWrap: 'wrap' }}>
            <label className="row" style={{ gap: 6 }}>Keep at least
              <input className="input sm" style={{ width: 52 }} inputMode="numeric" value={d.floorMonths ?? ''} onChange={(e) => up(i, { floorMonths: Number(e.target.value) || undefined })} aria-label="Floor in months" />
              months of essentials here
            </label>
            <label className="row" style={{ gap: 6 }}>Split inside
              <input className="input sm" style={{ width: 170 }} placeholder="Active 50, Pending 50" defaultValue={(d.split ?? []).map((x) => `${x.label} ${x.percent}`).join(', ')}
                onBlur={(e) => up(i, { split: parseSplit(e.target.value) })} aria-label="Split inside the bucket" />
            </label>
          </div>
        </div>
      ))}
      <button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setDrafts([...drafts, blank()])}><Plus size={14} /> Add a bucket</button>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn ghost" onClick={onBack}><ArrowLeft size={14} /> Other plans</button>
        <span className="spacer" />
        <button className="btn primary" disabled={!valid} onClick={save}>Save plan</button>
      </div>
    </div>
  )
}

/** "Active 50, Pending 50" → [{ label: 'Active', percent: 50 }, …]. */
export function parseSplit(text: string) {
  const parts = text.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^(.*?)[\s:]*(\d+(?:\.\d+)?)\s*%?$/)
    return m ? { label: m[1].trim() || 'Part', percent: Number(m[2]) } : null
  }).filter((x): x is { label: string; percent: number } => !!x)
  return parts.length ? parts : undefined
}
