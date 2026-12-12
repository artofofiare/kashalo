import React, { useMemo, useRef, useState } from 'react'
import { ArrowRight, CalendarPlus, CheckCircle2, CircleHelp, Copy, FileUp, Pencil, RotateCcw } from 'lucide-react'
import { ScrollFade, useScrollFade } from '@/components/foundations/scroll-fade/scroll-fade'
import { noteOptions, useStore } from '../lib/store'
import { fingerprint, parseNote, type NoteEntry } from '../lib/noteParser'
import { CURRENCIES, money, prettyDate, rateBetween, todayISO } from '../lib/format'
import type { NoteEdit } from '../lib/types'
import { PageHeader } from '../components/PageHeader'
import { NoteFileButton } from '../components/NoteFileButton'
import { AccountChip, Empty, Modal } from '../components/ui'
import { AccountSelect, AmountInput, ContactSelect, Field, FieldRow, FormFooter } from '../components/forms'

const BULLET = '– '

/**
 * The note as a sheet of A4: ruled lines live on the sheet behind the text and move with it,
 * text wraps onto the next rule, every line starts with a dash, and lines already queued are struck through.
 */
function Paper({ text, done, active, onActive, onChange }: { text: string; done: Set<string>; active: string | null; onActive: (fp: string | null) => void; onChange: (v: string) => void }) {
  const lines = text.split('\n')
  const ref = useRef<HTMLTextAreaElement>(null)
  // Which line the caret is on, so its reading lights up on the right.
  const pickLine = () => {
    const el = ref.current
    if (!el) return
    const at = el.selectionStart
    const start = el.value.lastIndexOf('\n', at - 1) + 1
    const end = el.value.indexOf('\n', at)
    const line = el.value.slice(start, end < 0 ? undefined : end).trim()
    onActive(line && line !== BULLET.trim() ? fingerprint(line) : null)
  }
  // Enter starts the next line with a dash; Enter on an empty dash line takes the dash away.
  const onKeyDown = (ev: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (ev.key !== 'Enter' || ev.shiftKey || ev.nativeEvent.isComposing) return
    const el = ev.currentTarget
    const { selectionStart: a, selectionEnd: b, value } = el
    const lineStart = value.lastIndexOf('\n', a - 1) + 1
    const current = value.slice(lineStart, a)
    ev.preventDefault()
    if (current.trim() === BULLET.trim()) {
      const next = value.slice(0, lineStart) + value.slice(a)
      onChange(next)
      requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart))
      return
    }
    const next = value.slice(0, a) + '\n' + BULLET + value.slice(b)
    onChange(next)
    const at = a + 1 + BULLET.length
    requestAnimationFrame(() => el.setSelectionRange(at, at))
  }
  return (
    <div className="paper-sheet a4" onClick={() => ref.current?.focus()}>
      <div className="paper-mirror" aria-hidden>
        {lines.map((l, i) => (
          <span key={i} data-fp={l.trim() ? fingerprint(l.trim()) : undefined} className={[l.trim() && done.has(fingerprint(l.trim())) ? 'struck' : '', l.trim() && active === fingerprint(l.trim()) ? 'hl' : ''].join(' ').trim() || undefined}>
            {l}
            {'\n'}
          </span>
        ))}
        {' '}
      </div>
      <textarea
        ref={ref}
        className="paper-input"
        spellCheck={false}
        value={text}
        onKeyDown={onKeyDown}
        onClick={pickLine}
        onKeyUp={(e) => e.key.startsWith('Arrow') && pickLine()}
        onFocus={() => { if (!text.trim()) onChange(BULLET) }}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Shared note"
        placeholder={'– Bills -> Everyday 120 for groceries\n– Took 240 from Emergency Fund to Everyday for the vet\n– Salary 2,000 came into Everyday'}
      />
    </div>
  )
}

/** Fix how Kash read one line: amount and currency, accounts, contact, date borrowed, note. */
function LineSheet({ entry, onClose }: { entry: NoteEntry; onClose: () => void }) {
  const s = useStore()
  const prev = s.note.edits?.[entry.fingerprint]
  const e = entry.kind === 'unclear' ? null : entry
  const [kind, setKind] = useState<'loan' | 'repayment' | 'inflow'>(e?.kind ?? 'loan')
  const [currency, setCurrency] = useState(e?.original?.currency ?? s.currency)
  const [amount, setAmount] = useState(e ? String(e.original?.amount ?? e.amount) : '')
  const [lender, setLender] = useState(e ? (e.kind === 'loan' ? e.lenderId : e.kind === 'repayment' ? e.toId : '') : '')
  const [borrower, setBorrower] = useState(e ? (e.kind === 'loan' ? e.borrowerId : e.kind === 'repayment' ? e.fromId : e.accountId) : '')
  const [contact, setContact] = useState<string | undefined>(e?.kind === 'loan' ? e.contactId : undefined)
  const [date, setDate] = useState(e?.dated ? e.date : prev?.date ?? '')
  const [reason, setReason] = useState(e?.reason ?? '')
  const n = Number(amount.replace(/,/g, ''))
  const ok = n > 0 && (kind === 'inflow' ? !!borrower : lender && borrower && lender !== borrower)
  const currencies = [...new Set([s.currency, 'USD', 'NGN', 'EUR', 'GBP', ...Object.keys(CURRENCIES)])]
  const inMain = currency === s.currency ? n : n * rateBetween(s.rates, currency, s.currency)
  const save = () => {
    if (!ok) return
    const edit: NoteEdit = {
      kind, reason: reason.trim() || undefined,
      ...(kind === 'inflow' ? { accountId: borrower } : { lenderId: lender, borrowerId: borrower, contactId: contact }),
      amount: +inMain.toFixed(2),
      ...(currency !== s.currency ? { original: { amount: n, currency, rate: rateBetween(s.rates, s.currency, currency) } } : {}),
      ...(date ? { date } : {}),
    }
    s.setNoteEdit(entry.fingerprint, edit)
    s.notify('Line updated', true)
    onClose()
  }
  return (
    <Modal title="Edit this line" sub={<code className="sheet-code">{entry.line}</code>} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(ev) => { ev.preventDefault(); save() }}>
        <div className="kind-pick" role="radiogroup" aria-label="What happened">
          <button type="button" role="radio" aria-checked={kind === 'loan'} className={kind === 'loan' ? 'on' : ''} onClick={() => setKind('loan')}>Borrowed</button>
          <button type="button" role="radio" aria-checked={kind === 'repayment'} className={kind === 'repayment' ? 'on' : ''} onClick={() => setKind('repayment')}>Paid back</button>
          <button type="button" role="radio" aria-checked={kind === 'inflow'} className={kind === 'inflow' ? 'on' : ''} onClick={() => setKind('inflow')}>Money in</button>
        </div>
        <Field label="Amount" help={currency !== s.currency && n > 0 ? `≈ ${CURRENCIES[s.currency]?.symbol ?? ''}${inMain.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${s.currency}` : undefined}>
          <AmountInput value={amount} onChange={setAmount} currency={currency} currencies={currencies} onCurrency={setCurrency} autoFocus />
        </Field>
        {kind === 'inflow' ? (
          <FieldRow>
            <Field label="Came into"><AccountSelect value={borrower} onChange={setBorrower} /></Field>
            <Field label="Date received"><input className="input" type="date" value={date} max={todayISO()} onChange={(ev) => setDate(ev.target.value)} /></Field>
          </FieldRow>
        ) : (
          <>
            <FieldRow>
              <Field label={kind === 'loan' ? 'Taken from' : 'Paid back to'}><AccountSelect value={lender} onChange={setLender} /></Field>
              <Field label={kind === 'loan' ? 'Owed by' : 'Paid by'} error={lender && lender === borrower ? 'Pick two different accounts' : undefined}><AccountSelect value={borrower} onChange={setBorrower} /></Field>
            </FieldRow>
            <FieldRow>
              <Field label={kind === 'loan' ? 'Date borrowed' : 'Date paid'}><input className="input" type="date" value={date} max={todayISO()} onChange={(ev) => setDate(ev.target.value)} /></Field>
              {kind === 'loan' && <Field label="For"><ContactSelect value={contact} onChange={setContact} placeholder="No one" /></Field>}
            </FieldRow>
          </>
        )}
        <Field label={kind === 'inflow' ? 'What it was' : 'Note'}><input className="input" value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder={kind === 'inflow' ? 'e.g. Salary, client payment' : 'e.g. Groceries before payday'} /></Field>
        <FormFooter
          danger={prev && <button type="button" className="btn" onClick={() => { s.setNoteEdit(entry.fingerprint, null); s.notify('Back to Kash’s reading', true); onClose() }}><RotateCcw size={14} /> Undo my changes</button>}
          secondary={<button type="button" className="btn" onClick={onClose}>Cancel</button>}
          primary={<button className="btn primary" disabled={!ok}>Save</button>}
        />
      </form>
    </Modal>
  )
}

const HOW = [
  ['Bills -> Everyday 50 for lunch', 'Money moved. Everyday owes Bills.'],
  ['Everyday borrowed 60 from Travel', 'The same, said differently.'],
  ['Bills paid 18.99 for Everyday (Amazon)', 'One account covered another’s cost.'],
  ['Sent 120 Everyday -> Bills', 'A repayment. Closes the loan.'],
  ['Salary 2,000 came into Everyday', 'Money in. Waits on Balance for a yes.'],
  ['2026-12-04 … or 12/4 …', 'The date it happened.'],
  ['# anything', 'Ignored.'],
]

function HowTo() {
  return (
    <span className="how-tip">
      <button className="btn sm ghost" aria-describedby="how-tip"><CircleHelp size={14} /> How to write a line</button>
      <span className="how-pop" role="tooltip" id="how-tip">
        <span className="how-title">One money move per line. Kash reads them as you type.</span>
        {HOW.map(([code, means]) => (
          <span key={code} className="how-row"><code>{code}</code><span className="muted">{means}</span></span>
        ))}
      </span>
    </span>
  )
}

/** Bring an element into view inside its own column only, never moving the page. */
function scrollInPane(el: Element | null) {
  const pane = el?.closest('.pane')
  if (!el || !pane) return
  const r = el.getBoundingClientRect()
  const p = pane.getBoundingClientRect()
  if (r.top >= p.top + 8 && r.bottom <= p.bottom - 8) return
  pane.scrollTo({ top: pane.scrollTop + r.top - p.top - p.height / 2 + r.height / 2, behavior: 'smooth' })
}

/** A scroll region with the soft top edge, scrolling on its own under the pointer. */
function Pane({ className, children }: { className?: string; children: React.ReactNode }) {
  const fade = useScrollFade()
  return (
    <div className="pane-wrap">
      <div className={`pane ${className ?? ''}`} onScroll={fade.onScroll}>{children}</div>
      <ScrollFade progress={fade.progress} surfaceClassName="from-background-full" />
    </div>
  )
}

export function Note() {
  const s = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState<NoteEntry | null>(null)
  const [active, setActive] = useState<string | null>(null)
  // Clicking one side lights up and scrolls to the matching line on the other.
  const fromSheet = (fp: string | null) => {
    setActive(fp)
    if (fp) requestAnimationFrame(() => scrollInPane(document.querySelector(`.note-list [data-fp="${fp}"]`)))
  }
  const fromList = (fp: string) => {
    setActive(fp)
    requestAnimationFrame(() => scrollInPane(document.querySelector(`.paper-mirror [data-fp="${fp}"]`)))
  }
  const entries = parseNote(s.note.text, s.accounts, noteOptions(s))
  const done = useMemo(() => new Set(s.note.imported), [s.note.imported])
  // A line is ready to queue once Kash knows when it happened.
  const ready = (e: NoteEntry) => e.kind !== 'unclear' && !done.has(e.fingerprint) && !!e.dated
  const queueable = entries.filter(ready)
  const missing = entries.filter((e) => e.kind !== 'unclear' && !done.has(e.fingerprint) && !e.dated).length
  // Older to-dos have no link back to their line, so fall back to matching what the line says.
  const loanOf = (e: NoteEntry) =>
    s.loans.find((l) => l.noteFp === e.fingerprint) ??
    (e.kind === 'loan' ? s.loans.find((l) => !l.noteFp && l.date === e.date && l.lenderId === e.lenderId && l.borrowerId === e.borrowerId && Math.abs(l.amount - e.amount) < 0.01) : undefined)
  const setDate = (fp: string, date: string) => s.setNoteEdit(fp, { ...(s.note.edits?.[fp] ?? {}), date })
  const queue = (only?: string[]) => {
    const r = s.importNote(only)
    const parts = [r.loans && `${r.loans} to pay back`, r.repayments && `${r.repayments} repayment${r.repayments === 1 ? '' : 's'}`, r.inflows && `${r.inflows} money in`].filter(Boolean)
    s.notify(parts.length ? `Queued on Balance: ${parts.join(', ')}` : 'Nothing new to queue', true)
  }

  return (
    <>
      <PageHeader
        title="Shared note"
        sub="Jot down money moves as they happen. Queue them, then mark them sent on Balance."
        actions={
          <>
            <HowTo />
            <NoteFileButton />
            <button className="btn sm" onClick={() => fileRef.current?.click()}><FileUp size={14} /> Load .txt / .md</button>
            <button className="btn sm" onClick={() => { navigator.clipboard.writeText(s.note.text); s.notify('Note copied') }}><Copy size={14} /> Copy</button>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.md,text/plain"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                const text = await f.text()
                s.checkpoint()
                s.setNoteText(s.note.text ? `${s.note.text.trimEnd()}\n${text}` : text)
                s.notify(`Added ${f.name} to the note`, true)
                e.target.value = ''
              }}
            />
          </>
        }
      />

      <div className="note-layout">
        <Pane className="paper-pane">
          <Paper text={s.note.text} done={done} active={active} onActive={fromSheet} onChange={s.setNoteText} />
          <div className="tiny faint paper-foot">Saved {prettyDate(s.note.updatedAt)} · struck-through lines are already queued</div>
        </Pane>

        <section className="note-side">
          <div className="note-side-head">
            <div>
              <h2 className="card-title">What Kash understood</h2>
              <div className="tiny faint">{queueable.length ? `${queueable.length} ready` : 'Nothing new'}{missing ? ` · ${missing} need${missing === 1 ? 's' : ''} a date` : ''}</div>
            </div>
            <button className="btn sm primary" disabled={!queueable.length} onClick={() => queue(queueable.map((e) => e.fingerprint))}>
              {queueable.length ? `Add ${queueable.length} to Queue` : missing ? 'Add dates first' : 'All queued'}
            </button>
          </div>
          <Pane className="note-list">
            {entries.length === 0 && <Empty title="Nothing yet">Write a line on the sheet and it shows up here.</Empty>}
            {entries.map((e, i) => {
              const isDone = done.has(e.fingerprint)
              const loan = isDone && e.kind === 'loan' ? loanOf(e) : undefined
              const waitingIn = isDone && e.kind === 'inflow' ? s.bankReview.find((x) => x.noteFp === e.fingerprint) : undefined
              return (
                <div
                  className={`nrow ${isDone ? 'is-done' : ''} ${e.kind} ${active === e.fingerprint ? 'hl' : ''}`}
                  key={e.fingerprint + i}
                  data-fp={e.fingerprint}
                  onClick={(ev) => { if (!(ev.target as HTMLElement).closest('button, input, label, a')) fromList(e.fingerprint) }}
                >
                  <div className="nrow-top">
                    <span className={`nrow-kind ${e.kind}`}>{e.kind === 'loan' ? 'Owed' : e.kind === 'repayment' ? 'Paid back' : e.kind === 'inflow' ? 'Money in' : 'Unclear'}</span>
                    {e.kind !== 'unclear' && <b className="num nrow-amt">{money(e.amount)}</b>}
                    <button className="icon-btn" aria-label={`Edit "${e.line}"`} title="Edit this line" onClick={() => setEditing(e)}><Pencil size={13} /></button>
                  </div>
                  {e.kind === 'unclear' ? (
                    <div className="small" style={{ color: 'var(--warn)' }}>{e.why}. <button className="link" onClick={() => setEditing(e)}>Fill it in</button></div>
                  ) : e.kind === 'loan' ? (
                    <div className="nrow-what"><AccountChip id={e.borrowerId} /> <span className="faint">owes</span> <AccountChip id={e.lenderId} /></div>
                  ) : e.kind === 'repayment' ? (
                    <div className="nrow-what"><AccountChip id={e.fromId} /> <ArrowRight size={12} className="faint" /> <AccountChip id={e.toId} /></div>
                  ) : (
                    <div className="nrow-what"><span className="faint">into</span> <AccountChip id={e.accountId} /></div>
                  )}
                  {e.kind !== 'unclear' && (
                    <div className="nrow-foot">
                      <span className="tiny faint nrow-why">
                        {e.reason}
                        {e.original && <> · {CURRENCIES[e.original.currency]?.symbol}{e.original.amount.toLocaleString()}</>}
                      </span>
                      {isDone ? (
                        loan && loan.status === 'open' ? (
                          <button className="chip-link" onClick={() => s.goTo('balance', `loan:${loan.id}`)}>On Balance <ArrowRight size={11} /></button>
                        ) : waitingIn ? (
                          <button className="chip-link" onClick={() => s.goTo('balance', `in:${waitingIn.id}`)}>On Balance <ArrowRight size={11} /></button>
                        ) : (
                          <span className="chip-done"><CheckCircle2 size={12} /> {loan?.balancedAt ? `Sent ${prettyDate(loan.balancedAt)}` : e.kind === 'inflow' ? 'Received' : 'Done'}</span>
                        )
                      ) : e.dated ? (
                        <span className="row" style={{ gap: 6 }}>
                          <span className="tiny faint">{prettyDate(e.date)}</span>
                          <button className="btn xs" onClick={() => queue([e.fingerprint])}>Queue</button>
                        </span>
                      ) : (
                        <span className="row" style={{ gap: 4 }}>
                          <label className="date-ask">
                            <CalendarPlus size={12} /> {e.kind === 'loan' ? 'When?' : 'Date?'}
                            <input type="date" max={todayISO()} onChange={(ev) => ev.target.value && setDate(e.fingerprint, ev.target.value)} aria-label={e.kind === 'loan' ? 'Date borrowed' : e.kind === 'inflow' ? 'Date received' : 'Date paid'} />
                          </label>
                          <button className="btn xs ghost" onClick={() => setDate(e.fingerprint, todayISO())}>Today</button>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            {s.note.imported.length > 0 && (
              <button className="link tiny reset-link" title="Forget which lines were queued, so they can be queued again" onClick={() => { s.checkpoint(); s.replaceData({ note: { ...s.note, imported: [] } }) }}>
                <RotateCcw size={11} /> Forget what’s been queued
              </button>
            )}
          </Pane>
        </section>
      </div>
      {editing && <LineSheet entry={editing} onClose={() => setEditing(null)} />}
    </>
  )
}
