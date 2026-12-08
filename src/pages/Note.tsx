import { useMemo, useRef, useState } from 'react'
import { ArrowRight, CalendarPlus, CheckCircle2, CircleHelp, Copy, FileUp, Pencil, Plus, RotateCcw } from 'lucide-react'
import { noteOptions, useStore } from '../lib/store'
import { fingerprint, parseNote, type NoteEntry } from '../lib/noteParser'
import { CURRENCIES, money, prettyDate, rateBetween, todayISO } from '../lib/format'
import type { NoteEdit } from '../lib/types'
import { PageHeader } from '../components/PageHeader'
import { AccountChip, AskKash, Empty, Modal } from '../components/ui'
import { AccountSelect, AmountInput, ContactSelect, Field, FieldRow, FormFooter } from '../components/forms'

/**
 * The note as real paper: ruled lines live on the sheet behind the text and move with it,
 * text wraps onto the next rule, and lines already added as to-dos are struck through.
 */
function Paper({ text, done, onChange }: { text: string; done: Set<string>; onChange: (v: string) => void }) {
  const lines = text.split('\n')
  return (
    <div className="paper-sheet">
      <div className="paper-mirror" aria-hidden>
        {lines.map((l, i) => (
          <span key={i} className={l.trim() && done.has(fingerprint(l.trim())) ? 'struck' : undefined}>
            {l}
            {'\n'}
          </span>
        ))}
        {' '}
      </div>
      <textarea
        className="paper-input"
        spellCheck={false}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Shared note"
        placeholder={'Bills -> Everyday 120 for groceries\nTook 240 from Emergency Fund to Everyday for the vet\nSent 120 Everyday -> Bills'}
      />
    </div>
  )
}

/** Fix how Kash read one line: amount and currency, accounts, contact, date borrowed, note. */
function LineSheet({ entry, onClose }: { entry: NoteEntry; onClose: () => void }) {
  const s = useStore()
  const prev = s.note.edits?.[entry.fingerprint]
  const e = entry.kind === 'unclear' ? null : entry
  const [kind, setKind] = useState<'loan' | 'repayment'>(e?.kind ?? 'loan')
  const [currency, setCurrency] = useState(e?.original?.currency ?? s.currency)
  const [amount, setAmount] = useState(e ? String(e.original?.amount ?? e.amount) : '')
  const [lender, setLender] = useState(e ? (e.kind === 'loan' ? e.lenderId : e.toId) : '')
  const [borrower, setBorrower] = useState(e ? (e.kind === 'loan' ? e.borrowerId : e.fromId) : '')
  const [contact, setContact] = useState<string | undefined>(e?.kind === 'loan' ? e.contactId : undefined)
  const [date, setDate] = useState(e?.dated ? e.date : prev?.date ?? '')
  const [reason, setReason] = useState(e?.reason ?? '')
  const n = Number(amount.replace(/,/g, ''))
  const ok = n > 0 && lender && borrower && lender !== borrower
  const currencies = [...new Set([s.currency, 'USD', 'NGN', 'EUR', 'GBP', ...Object.keys(CURRENCIES)])]
  const inMain = currency === s.currency ? n : n * rateBetween(s.rates, currency, s.currency)
  const save = () => {
    if (!ok) return
    const edit: NoteEdit = {
      kind, lenderId: lender, borrowerId: borrower, reason: reason.trim() || undefined, contactId: contact,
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
        </div>
        <Field label="Amount" help={currency !== s.currency && n > 0 ? `≈ ${CURRENCIES[s.currency]?.symbol ?? ''}${inMain.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${s.currency}` : undefined}>
          <AmountInput value={amount} onChange={setAmount} currency={currency} currencies={currencies} onCurrency={setCurrency} autoFocus />
        </Field>
        <FieldRow>
          <Field label={kind === 'loan' ? 'Taken from' : 'Paid back to'}><AccountSelect value={lender} onChange={setLender} /></Field>
          <Field label={kind === 'loan' ? 'Owed by' : 'Paid by'} error={lender && lender === borrower ? 'Pick two different accounts' : undefined}><AccountSelect value={borrower} onChange={setBorrower} /></Field>
        </FieldRow>
        <FieldRow>
          <Field label={kind === 'loan' ? 'Date borrowed' : 'Date paid'}><input className="input" type="date" value={date} max={todayISO()} onChange={(ev) => setDate(ev.target.value)} /></Field>
          {kind === 'loan' && <Field label="For"><ContactSelect value={contact} onChange={setContact} placeholder="No one" /></Field>}
        </FieldRow>
        <Field label="Note"><input className="input" value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder="e.g. Groceries before payday" /></Field>
        <FormFooter
          danger={prev && <button type="button" className="btn" onClick={() => { s.setNoteEdit(entry.fingerprint, null); s.notify('Back to Kash’s reading', true); onClose() }}><RotateCcw size={14} /> Undo my changes</button>}
          secondary={<button type="button" className="btn" onClick={onClose}>Cancel</button>}
          primary={<button className="btn primary" disabled={!ok}>Save</button>}
        />
      </form>
    </Modal>
  )
}

export function Note() {
  const s = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [editing, setEditing] = useState<NoteEntry | null>(null)
  const entries = parseNote(s.note.text, s.accounts, noteOptions(s))
  const done = useMemo(() => new Set(s.note.imported), [s.note.imported])
  const fresh = entries.filter((e) => e.kind !== 'unclear' && !done.has(e.fingerprint))
  // Older to-dos have no link back to their line, so fall back to matching what the line says.
  const loanOf = (e: NoteEntry) =>
    s.loans.find((l) => l.noteFp === e.fingerprint) ??
    (e.kind === 'loan' ? s.loans.find((l) => !l.noteFp && l.date === e.date && l.lenderId === e.lenderId && l.borrowerId === e.borrowerId && Math.abs(l.amount - e.amount) < 0.01) : undefined)
  const askDate = (fp: string, date: string) => s.setNoteEdit(fp, { ...(s.note.edits?.[fp] ?? {}), date })

  return (
    <>
      <PageHeader title="Shared note" sub="Jot down money moves as they happen. Kash turns each line into a to-do on Balance." />

      <div className="grid g-split" style={{ alignItems: 'start' }}>
        <section className="stack">
          <div className="row">
            <button className="btn sm" onClick={() => fileRef.current?.click()}><FileUp size={14} /> Load .txt / .md</button>
            <button className="btn sm" onClick={() => { navigator.clipboard.writeText(s.note.text); s.notify('Note copied') }}><Copy size={14} /> Copy</button>
            <span className="spacer" />
            <span className="tiny faint">Saved {prettyDate(s.note.updatedAt)}</span>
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
          </div>
          <Paper text={s.note.text} done={done} onChange={s.setNoteText} />
          <details className="card note-how" style={{ padding: '12px 16px' }}>
            <summary className="eyebrow">How to write a line</summary>
            <div className="note-help small" style={{ marginTop: 10 }}>
              {[
                ['Bills -> Everyday 50 for lunch', 'Money moved. Everyday owes Bills.'],
                ['Everyday borrowed 60 from Travel', 'Same thing, said differently.'],
                ['Bills paid 18.99 for Everyday (Amazon)', 'One account covered another’s cost.'],
                ['Sent 120 Everyday -> Bills', 'A repayment. Closes the loan.'],
                ['2026-12-04 … or 12/4 …', 'Date borrowed.'],
                ['# anything', 'Ignored.'],
              ].map(([code, means]) => (
                <div key={code} className="row" style={{ gap: 12, alignItems: 'baseline' }}>
                  <code>{code}</code>
                  <span className="muted">{means}</span>
                </div>
              ))}
            </div>
          </details>
        </section>

        <section className="card note-read">
          <div className="card-head" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <h2 className="card-title" style={{ whiteSpace: 'nowrap' }}>What Kash understood</h2>
            <span className="hint">{fresh.length} new</span>
            <span className="spacer" />
            <button
              className="btn sm primary"
              disabled={!fresh.length}
              onClick={() => {
                const r = s.importNote()
                s.notify(`Added ${r.loans} to-do${r.loans === 1 ? '' : 's'} to Balance${r.repayments ? ` and ${r.repayments} repayment${r.repayments === 1 ? '' : 's'}` : ''}`, true)
              }}
            >
              <Plus size={14} /> {fresh.length ? `Add ${fresh.length} to-do${fresh.length === 1 ? '' : 's'}` : 'All added'}
            </button>
          </div>
          {entries.length === 0 && <Empty title="Nothing yet">Write a line on the left and it’ll show up here.</Empty>}
          <div className="list note-list">
            {entries.map((e, i) => {
              const isDone = done.has(e.fingerprint)
              const loan = isDone ? loanOf(e) : undefined
              return (
                <div className={`list-row note-row ${isDone ? 'is-done' : ''}`} key={e.fingerprint + i}>
                  <div style={{ paddingTop: 2 }}>
                    {e.kind === 'unclear' ? <CircleHelp size={16} color="var(--warn)" /> : isDone ? <CheckCircle2 size={16} color="var(--good)" /> : <span className="dot" style={{ background: 'var(--brass)', marginTop: 4 }} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="note-line">{e.line}</div>
                    {e.kind === 'unclear' ? (
                      <div className="small" style={{ color: 'var(--warn)' }}>{e.why}. <button className="link" onClick={() => setEditing(e)}>Fill it in</button></div>
                    ) : e.kind === 'loan' ? (
                      <div className="row wrap small" style={{ gap: 6, marginTop: 2 }}>
                        <AccountChip id={e.borrowerId} /> owes <AccountChip id={e.lenderId} />
                        <b className="num">{money(e.amount)}</b>
                        {e.original && <span className="faint num">({CURRENCIES[e.original.currency]?.symbol}{e.original.amount.toLocaleString()})</span>}
                        <span className="faint">· {e.reason}{e.mode === 'covered' ? ' · covered a cost' : ''}</span>
                      </div>
                    ) : (
                      <div className="row wrap small" style={{ gap: 6, marginTop: 2 }}>
                        Repayment <AccountChip id={e.fromId} /> <ArrowRight size={12} /> <AccountChip id={e.toId} /> <b className="num">{money(e.amount)}</b>
                      </div>
                    )}
                    {e.kind !== 'unclear' && (
                      <div className="row wrap tiny faint" style={{ gap: 8, marginTop: 4 }}>
                        {e.dated || isDone ? (
                          <span>{e.kind === 'loan' ? 'Borrowed' : 'Paid'} {prettyDate(e.date)}</span>
                        ) : (
                          <label className="date-ask">
                            <CalendarPlus size={12} /> {e.kind === 'loan' ? 'Date borrowed?' : 'Date paid?'}
                            <input type="date" max={todayISO()} defaultValue={e.date} onChange={(ev) => ev.target.value && askDate(e.fingerprint, ev.target.value)} aria-label={e.kind === 'loan' ? 'Date borrowed' : 'Date paid'} />
                          </label>
                        )}
                        {loan?.status === 'balanced' && loan.balancedAt && <span style={{ color: 'var(--good)' }}>Paid back {prettyDate(loan.balancedAt)}</span>}
                      </div>
                    )}
                  </div>
                  <div className="note-acts">
                    {e.kind !== 'unclear' && (isDone ? (
                      loan && loan.status === 'open' ? (
                        <button className="badge good link-badge" onClick={() => s.goTo('balance', `loan:${loan.id}`)} title="Open it on Balance">On Balance <ArrowRight size={11} /></button>
                      ) : <span className="badge good">{e.kind === 'repayment' ? 'Recorded' : loan ? 'Balanced' : 'Added'}</span>
                    ) : (
                      <button className="btn sm ghost" onClick={() => { s.importNote([e.fingerprint]); s.notify('Added to Balance', true) }}>Add</button>
                    ))}
                    <button className="icon-btn" aria-label={`Edit "${e.line}"`} title="Edit" onClick={() => setEditing(e)}><Pencil size={14} /></button>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="row" style={{ marginTop: 14, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <AskKash prompt="Read my shared note, add anything new as to-dos, and tell me what I need to send tonight." label="Ask Kash to process the note" />
            <span className="spacer" />
            {s.note.imported.length > 0 && (
              <button className="btn sm ghost" title="Forget which lines were added, so they can be added again" onClick={() => { s.checkpoint(); s.replaceData({ note: { ...s.note, imported: [] } }) }}>
                <RotateCcw size={13} /> Reset
              </button>
            )}
          </div>
        </section>
      </div>
      {editing && <LineSheet entry={editing} onClose={() => setEditing(null)} />}
    </>
  )
}
