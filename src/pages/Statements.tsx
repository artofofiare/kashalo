import { useState } from 'react'
import { FileUp, Sparkles, Check, X, ArrowDownToLine } from 'lucide-react'
import { useStore } from '../lib/store'
import { detectStatementAccount } from '../lib/banks'
import { AccountLogo } from '../components/BankLogo'
import { sampleStatementCSV } from '../lib/statement'
import { STATEMENT_ACCEPT, StatementReadError, readStatementFile } from '../lib/statementFiles'
import { money, prettyDate, todayISO } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { AccountChip, AskKash, Empty } from '../components/ui'
import type { FlagKind } from '../lib/types'
import { KTable } from '../components/KTable'
import { Chip, type ChipColor } from '@/components/base/badges/chip'

const FLAG_UI: Record<FlagKind, { label: string; chip: ChipColor }> = {
  'transfer-out': { label: 'Unrecorded transfer out', chip: 'yellow' },
  'transfer-in': { label: 'Unrecorded transfer in', chip: 'yellow' },
  covered: { label: 'Wrong account paid', chip: 'rose' },
  matched: { label: 'Already recorded', chip: 'lime' },
  spending: { label: 'Spending', chip: 'soft' },
  income: { label: 'Income', chip: 'blue' },
}

export function Statements() {
  const s = useStore()
  const live = s.accounts.filter((a) => !a.archived)
  // '' = work it out from the file: last 4 digits, account name or bank.
  const [accountId, setAccountId] = useState('')
  const [unsure, setUnsure] = useState<{ name: string; text: string } | null>(null)
  const [paste, setPaste] = useState('')
  const [over, setOver] = useState(false)
  const [reading, setReading] = useState<{ label: string; pct?: number } | null>(null)
  const readFile = async (f: File) => {
    setReading({ label: 'Reading' })
    try {
      const { text } = await readStatementFile(f, (label, pct) => setReading({ label, pct }))
      load(f.name, text)
    } catch (e) {
      s.notify(e instanceof StatementReadError ? e.message : 'Couldn’t read that file')
    } finally {
      setReading(null)
    }
  }
  const st = s.statement
  const flagOf = (id: string) => st!.flags.find((x) => x.rowId === id)!

  const load = (name: string, text: string, forced?: string) => {
    const id = forced || accountId || detectStatementAccount(name, text, s.accounts, s.banks)?.id
    if (!id) return setUnsure({ name, text })
    setUnsure(null)
    const acc = s.accounts.find((a) => a.id === id)
    const r = s.loadStatement(id, name, text)
    const n = r.flags.filter((f) => f.proposal).length
    s.notify(r.rows.length ? `${acc && !accountId && !forced ? `Matched to ${acc.name} · ` : ''}Read ${r.rows.length} lines · ${n} need balancing` : 'Couldn’t find any rows in that file')
  }

  const pending = st?.flags.filter((f) => f.proposal && !f.handled) ?? []
  const importable = st?.flags.filter((f) => (f.kind === 'spending' || f.kind === 'income') && !f.handled) ?? []

  return (
    <>
      <PageHeader title="Statements" sub="Load a statement and Kash spots where balancing is needed, and how much." />

      {!st && (
        <section className="card">
          <div className="stmt-form">
            <div className="stmt-step">
              <div className="stmt-step-head"><span className="stmt-n">1</span><label className="stmt-label" htmlFor="stmt-account">Account</label></div>
              <div className="stmt-help">Leave it on “Work it out” and Kash reads the bank, account name or last 4 digits from the file.</div>
              <div className="stmt-body">
                <select id="stmt-account" className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  <option value="">Work it out from the file</option>
                  {live.map((a) => <option key={a.id} value={a.id}>{a.name}{a.institution ? ` · ${a.institution.split('·')[0].trim()}` : ''}{a.last4 ? ` ··${a.last4}` : ''}</option>)}
                </select>
              </div>
            </div>

            {unsure && (
              <div className="which-bank stmt-body" role="alert">
                <div style={{ fontWeight: 500 }}>Which account is “{unsure.name}” from?</div>
                <div className="small muted">Kash couldn’t tell from the file. Pick one and it reads it straight away.</div>
                <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                  {live.map((a) => (
                    <button key={a.id} className="plan-acct" onClick={() => load(unsure.name, unsure.text, a.id)}>
                      <AccountLogo account={a} size={16} /> {a.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="stmt-step">
              <div className="stmt-step-head"><span className="stmt-n">2</span><span className="stmt-label">Upload the statement</span></div>
              <div className="stmt-help">A CSV export reads best. A PDF statement or a clear photo of one works too. It’s read as soon as you drop it.</div>
              <div className="stmt-body">
                <label
                  className={`stmt-drop ${over ? 'over' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setOver(true) }}
                  onDragLeave={() => setOver(false)}
                  onDrop={async (e) => {
                    e.preventDefault()
                    setOver(false)
                    const f = e.dataTransfer.files[0]
                    if (f && !reading) void readFile(f)
                  }}
                >
                  <FileUp size={22} />
                  {reading ? (
                    <>
                      <span style={{ fontWeight: 550 }}>{reading.label}…</span>
                      <span className="stmt-progress" aria-hidden><i style={{ ['--w' as string]: `${reading.pct ?? 15}%` }} /></span>
                    </>
                  ) : (
                    <>
                      <span style={{ fontWeight: 550 }}>Drop a statement here, or choose a file</span>
                      <span className="tiny faint">CSV · PDF · photo</span>
                    </>
                  )}
                  <input type="file" accept={STATEMENT_ACCEPT} hidden disabled={!!reading} onChange={(e) => { const f = e.target.files?.[0]; if (f) void readFile(f); e.target.value = '' }} />
                </label>
              </div>
            </div>

            <div className="stmt-or">or</div>

            <div className="stmt-step">
              <div className="stmt-step-head"><span className="stmt-n">3</span><label className="stmt-label" htmlFor="stmt-paste">Paste lines</label></div>
              <div className="stmt-help">One per line: date, description, amount. Negative amounts are money out.</div>
              <div className="stmt-body">
                <textarea id="stmt-paste" className="textarea" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'2026-12-03, Transfer to savings, -200\n2026-12-03, Groceries, -64.20'} style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, width: '100%' }} />
              </div>
            </div>

            <div className="stmt-actions">
              <button className="btn primary" disabled={!paste.trim()} onClick={() => load('Pasted lines', paste)}>Read lines</button>
              {live.some((a) => a.id === 'acc_everyday') && (
                <button className="link small" onClick={() => { setAccountId('acc_everyday'); s.loadStatement('acc_everyday', 'sample-everyday.csv', sampleStatementCSV(todayISO())); s.notify('Loaded a sample Everyday statement') }}>Try a sample statement</button>
              )}
              <span className="spacer" />
              <span className="tiny faint">Read on this device. Nothing is uploaded.</span>
            </div>
          </div>
        </section>
      )}

      {st && (
        <>
          <section className="card" style={{ marginBottom: 18 }}>
            <div className="row wrap" style={{ gap: 18 }}>
              <div>
                <div className="eyebrow">Statement</div>
                <div className="row" style={{ marginTop: 6, gap: 8 }}>
                  <AccountChip id={st.accountId} /> <span className="faint small">{st.fileName}</span>
                </div>
              </div>
              <div><div className="eyebrow">Lines</div><div className="display num" style={{ fontSize: 24 }}>{st.rows.length}</div></div>
              <div><div className="eyebrow">Need balancing</div><div className="display num" style={{ fontSize: 24, color: pending.length ? 'var(--warn)' : 'var(--good)' }}>{pending.length}</div></div>
              <div>
                <div className="eyebrow">Amount involved</div>
                <div className="display num" style={{ fontSize: 24 }}>{money(pending.reduce((x, f) => x + (f.proposal?.amount ?? 0), 0))}</div>
              </div>
              <span className="spacer" />
              <div className="row" style={{ gap: 8 }}>
                <AskKash prompt="Check the statement I just loaded and record any transfers or covered costs that need balancing." label="Ask Kash to handle it" />
                {importable.length > 0 && (
                  <button className="btn sm" onClick={() => { importable.forEach((f) => s.resolveFlag(f.rowId, 'import')); s.notify(`Imported ${importable.length} entries`, true) }}>
                    <ArrowDownToLine size={14} /> Import {importable.length} to ledger
                  </button>
                )}
                <button className="btn sm ghost" onClick={s.clearStatement}>Load another</button>
              </div>
            </div>
          </section>

          {st.rows.length === 0 ? (
            <Empty title="No rows found">Check the file has date, description and amount columns.</Empty>
          ) : (
            <KTable
              ariaLabel="Statement lines"
              rows={st.rows}
              getId={(r) => r.id}
              fixed
              minWidth={760}
              pageSize={25}
              rowStyle={(r) => (flagOf(r.id).handled === 'ignored' ? { opacity: 0.5 } : undefined)}
              columns={[
                { id: 'date', header: 'Date', width: 84, sort: (r) => r.date, cell: (r) => <span className="faint">{prettyDate(r.date)}</span> },
                { id: 'description', header: 'Description', width: '28%', sort: (r) => r.description.toLowerCase(), cell: (r) => <span title={r.description}>{r.description}</span> },
                { id: 'amount', header: 'Amount', width: 110, align: 'right', sort: (r) => r.amount, cell: (r) => <span className={r.amount > 0 ? 'amount-pos' : ''}>{money(r.amount, { sign: true })}</span> },
                {
                  id: 'finding', header: 'Finding', sort: (r) => flagOf(r.id).kind,
                  cell: (r) => {
                    const f = flagOf(r.id)
                    const ui = FLAG_UI[f.kind]
                    return (
                      <span className="row" style={{ gap: 8, minWidth: 0 }}>
                        <Chip variant="caption" color={ui.chip} className="gap-1">{f.kind === 'covered' || f.kind.startsWith('transfer') ? <Sparkles size={11} /> : null}{ui.label}</Chip>
                        <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }} title={f.proposal || f.kind === 'matched' ? f.message : r.category}>{f.proposal || f.kind === 'matched' ? f.message : r.category}</span>
                      </span>
                    )
                  },
                },
                {
                  id: 'act', header: '', width: 160,
                  cell: (r) => {
                    const f = flagOf(r.id)
                    return f.handled ? (
                      <Chip variant="caption" color="soft">{f.handled === 'recorded' ? 'Loan recorded' : f.handled === 'imported' ? 'In ledger' : 'Ignored'}</Chip>
                    ) : f.proposal ? (
                      <div className="row" style={{ gap: 6 }}>
                        <button className="btn sm primary" onClick={() => { s.resolveFlag(r.id, 'record'); s.notify('Loan recorded', true) }}><Check size={13} /> Record</button>
                        <button className="icon-btn" title="Ignore" onClick={() => s.resolveFlag(r.id, 'ignore')}><X size={14} /></button>
                      </div>
                    ) : f.kind !== 'matched' ? (
                      <button className="btn sm ghost" onClick={() => { s.resolveFlag(r.id, 'import'); s.notify('Added to ledger', true) }}>Add to ledger</button>
                    ) : null
                  },
                },
              ]}
            />
          )}
          {pending.length > 0 && (
            <div className="small muted" style={{ marginTop: 12 }}>
              Recording a loan puts it on the Balance page, where Kash works out the transfer to square it. Counterparts: {[...new Set(pending.map((f) => f.counterpartId!))].map((id) => <span key={id} style={{ marginRight: 10 }}><AccountChip id={id} muted /></span>)}
            </div>
          )}
        </>
      )}
    </>
  )
}
