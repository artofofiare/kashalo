import { useMemo, useState } from 'react'
import { FileUp, Upload } from 'lucide-react'
import { useStore } from '../lib/store'
import { FIELD_LABEL, guessFields, headerRow, readSpreadsheet, toEntries, type Field, type Grid } from '../lib/sheetImport'
import { money, prettyDate } from '../lib/format'
import { Field as FormField, FormFooter } from './forms'
import { Modal } from './ui'

const FIELDS: Field[] = ['date', 'description', 'amount', 'out', 'in', 'category', 'skip']

/** Import CSV or Excel into the ledger: pick a file, check what each column is, pick the account. */
export function ImportSheet({ accountId, onClose }: { accountId?: string; onClose: () => void }) {
  const s = useStore()
  const accounts = s.accounts.filter((a) => !a.archived)
  const [file, setFile] = useState<string>('')
  const [grid, setGrid] = useState<Grid | null>(null)
  const [head, setHead] = useState(-1)
  const [fields, setFields] = useState<Field[]>([])
  const [acc, setAcc] = useState(accountId ?? accounts[0]?.id ?? '')
  const [dayFirst, setDayFirst] = useState(true)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)

  const load = async (f: File) => {
    setError('')
    try {
      const g = await readSpreadsheet(f)
      if (!g.length) throw new Error('That file is empty.')
      const h = headerRow(g)
      setFile(f.name)
      setGrid(g)
      setHead(h)
      setFields(h >= 0 ? guessFields(g[h]) : g[0].map((_, i) => (i === 0 ? 'date' : i === 1 ? 'description' : i === 2 ? 'amount' : 'skip')))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that file.')
    }
  }

  const result = useMemo(() => (grid ? toEntries(grid, head, fields, dayFirst) : { rows: [], skipped: 0 }), [grid, head, fields, dayFirst])
  const existing = useMemo(() => new Set(s.transactions.filter((t) => t.accountId === acc).map((t) => `${t.date}|${t.amount.toFixed(2)}`)), [s.transactions, acc])
  const fresh = result.rows.filter((r) => !existing.has(`${r.date}|${r.amount.toFixed(2)}`))
  const dupes = result.rows.length - fresh.length
  const hasAmount = fields.includes('amount') || fields.includes('out') || fields.includes('in')
  const ok = grid && fields.includes('date') && hasAmount && acc && fresh.length > 0
  const columns = grid ? (head >= 0 ? grid[head] : grid[0].map((_, i) => `Column ${i + 1}`)) : []
  const sample = grid ? grid.slice(head + 1, head + 3) : []

  const save = () => {
    const n = s.addTransactions(fresh.map((r) => ({ ...r, accountId: acc, kind: r.category === 'Transfer' ? 'transfer' : r.amount < 0 ? 'expense' : 'income', source: 'import' as const })))
    s.notify(`Imported ${n} entr${n === 1 ? 'y' : 'ies'}`, true)
    onClose()
  }

  return (
    <Modal title="Import entries" sub="From a CSV or Excel file. You check the columns before anything is added." onClose={onClose}>
      <div className="stack" style={{ gap: 16 }}>
        <label
          className={`drop-row ${drag ? 'over' : ''} ${grid ? 'done' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) load(f) }}
        >
          <input type="file" hidden accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = '' }} />
          {grid ? <FileUp size={18} /> : <Upload size={18} />}
          <span><b>{grid ? file : 'Choose a file'}</b>{grid ? ` · ${result.rows.length} rows read` : ' or drop it here · .csv or .xlsx'}</span>
        </label>
        {error && <div className="help error">{error}</div>}

        {grid && (
          <>
            <FormField label="Account">
              <select className="select" value={acc} onChange={(e) => setAcc(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </FormField>

            <div className="field">
              <div className="field-top"><label>What each column is</label></div>
              <div className="map-list">
                {columns.map((c, i) => (
                  <div key={i} className="map-row">
                    <div className="map-col">
                      <div className="map-name">{c || `Column ${i + 1}`}</div>
                      <div className="tiny faint map-eg">{sample.map((r) => r[i]).filter(Boolean).join(' · ') || '—'}</div>
                    </div>
                    <select className="select sm" value={fields[i] ?? 'skip'} onChange={(e) => setFields(fields.map((f, k) => (k === i ? (e.target.value as Field) : f === e.target.value && e.target.value !== 'skip' ? 'skip' : f)))}>
                      {FIELDS.map((f) => <option key={f} value={f}>{FIELD_LABEL[f]}</option>)}
                    </select>
                  </div>
                ))}
              </div>
              <label className="switch-row" style={{ marginTop: 10 }}>
                <input type="checkbox" checked={dayFirst} onChange={(e) => setDayFirst(e.target.checked)} /> Dates are day first (31/12)
              </label>
            </div>

            <div className="import-preview">
              <div className="small" style={{ fontWeight: 550 }}>{fresh.length} to add{dupes ? `, ${dupes} already in the ledger` : ''}{result.skipped ? `, ${result.skipped} rows without a date or amount` : ''}</div>
              {fresh.slice(0, 4).map((r, i) => (
                <div key={i} className="import-line">
                  <span className="tiny muted">{prettyDate(r.date)}</span>
                  <span className="nm">{r.description}</span>
                  <span className="tiny faint">{r.category}</span>
                  <span className={`num ${r.amount > 0 ? 'pos' : ''}`}>{money(r.amount, { sign: true })}</span>
                </div>
              ))}
            </div>
          </>
        )}

        <FormFooter
          secondary={<button type="button" className="btn" onClick={onClose}>Cancel</button>}
          primary={<button className="btn primary" disabled={!ok} onClick={save}>{fresh.length ? `Add ${fresh.length} entr${fresh.length === 1 ? 'y' : 'ies'}` : 'Add entries'}</button>}
        />
      </div>
    </Modal>
  )
}
