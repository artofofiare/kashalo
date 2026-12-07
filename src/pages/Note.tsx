import { useRef } from 'react'
import { ArrowRight, CheckCircle2, CircleHelp, FileUp, Copy, Plus, RotateCcw } from 'lucide-react'
import { useStore } from '../lib/store'
import { parseNote } from '../lib/noteParser'
import { money, prettyDate } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { AccountChip, AskKash, Empty } from '../components/ui'

export function Note() {
  const s = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const entries = parseNote(s.note.text, s.accounts)
  const fresh = entries.filter((e) => e.kind !== 'unclear' && !s.note.imported.includes(e.fingerprint))

  return (
    <>
      <PageHeader title="Shared note" sub="Jot down money moves as they happen. Kash turns each line into a to-do to balance later." placeholder="Ask Kash to read or tidy your note…" />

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
          <textarea
            className="paper"
            wrap="off"
            spellCheck={false}
            value={s.note.text}
            onChange={(e) => s.setNoteText(e.target.value)}
            placeholder={'Bills -> Everyday 120 for groceries\nTook 240 from Emergency Fund to Everyday for the vet\nSent 120 Everyday -> Bills'}
          />
          <div className="card" style={{ padding: '14px 16px' }}>
            <div className="eyebrow" style={{ marginBottom: 6 }}>How to write a line</div>
            <div className="note-help small">
              {[
                ['Bills -> Everyday 50 for lunch', 'Money moved. Everyday owes Bills.'],
                ['Everyday borrowed 60 from Travel', 'Same thing, said differently.'],
                ['Bills paid 18.99 for Everyday (Amazon)', 'One account covered another’s cost.'],
                ['Sent 120 Everyday -> Bills', 'A repayment. Closes the loan.'],
                ['2026-12-04 … or 12/4 …', 'Backdate a line.'],
                ['# anything', 'Ignored.'],
              ].map(([code, means]) => (
                <div key={code} className="row" style={{ gap: 12, alignItems: 'baseline' }}>
                  <code>{code}</code>
                  <span className="muted">{means}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-head" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <h2 className="card-title" style={{ whiteSpace: 'nowrap' }}>What Kash understood</h2>
            <span className="hint">{fresh.length} new</span>
            <span className="spacer" />
            <button
              className="btn sm primary"
              disabled={!fresh.length}
              onClick={() => {
                const r = s.importNote()
                s.notify(`Added ${r.loans} to-do${r.loans === 1 ? '' : 's'}${r.repayments ? ` and ${r.repayments} repayment${r.repayments === 1 ? '' : 's'}` : ''}`, true)
              }}
            >
              <Plus size={14} /> Add {fresh.length || ''} to to-dos
            </button>
          </div>
          {entries.length === 0 && <Empty title="Nothing yet">Write a line on the left and it’ll show up here.</Empty>}
          <div className="list">
            {entries.map((e, i) => {
              const done = s.note.imported.includes(e.fingerprint)
              return (
                <div className="list-row" key={i} style={{ alignItems: 'flex-start' }}>
                  <div style={{ paddingTop: 2 }}>
                    {e.kind === 'unclear' ? <CircleHelp size={16} color="var(--warn)" /> : done ? <CheckCircle2 size={16} color="var(--good)" /> : <span className="dot" style={{ background: 'var(--brass)', marginTop: 4 }} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="small faint" style={{ fontFamily: 'ui-monospace, Menlo, monospace', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.line}</div>
                    {e.kind === 'unclear' ? (
                      <div className="small" style={{ color: 'var(--warn)' }}>{e.why}. Try naming two accounts and an amount.</div>
                    ) : e.kind === 'loan' ? (
                      <div className="row wrap small" style={{ gap: 6, marginTop: 2 }}>
                        <AccountChip id={e.borrowerId} /> owes <AccountChip id={e.lenderId} />
                        <b className="num">{money(e.amount)}</b>
                        <span className="faint">· {e.reason}{e.mode === 'covered' ? ' · covered a cost' : ''}</span>
                      </div>
                    ) : (
                      <div className="row wrap small" style={{ gap: 6, marginTop: 2 }}>
                        Repayment <AccountChip id={e.fromId} /> <ArrowRight size={12} /> <AccountChip id={e.toId} /> <b className="num">{money(e.amount)}</b>
                      </div>
                    )}
                  </div>
                  {e.kind !== 'unclear' && (done ? <span className="badge good">To-do added</span> : (
                    <button className="btn sm ghost" onClick={() => { s.importNote([e.fingerprint]); s.notify('Added to to-dos', true) }}>Add</button>
                  ))}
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
    </>
  )
}
