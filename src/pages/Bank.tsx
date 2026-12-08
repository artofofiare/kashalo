import { useState } from 'react'
import { Building2, Check, ClipboardPaste, FileSpreadsheet, Globe2, Inbox, MessageSquareText, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { labelOf, useStore } from '../lib/store'
import { CATEGORIES } from '../lib/categories'
import { money, moneyIn, prettyDate } from '../lib/format'
import { ago } from '../lib/rates'
import { PageHeader } from '../components/PageHeader'
import { Empty } from '../components/ui'
import type { BankItem } from '../lib/types'

/** The ways money can come in. Only the ones that need nothing but this device work today. */
const PROVIDERS = [
  { id: 'alert', icon: MessageSquareText, name: 'Bank alerts', where: 'Any bank', how: 'Paste or forward the debit and credit alerts your bank already sends by SMS or email.', status: 'works' as const },
  { id: 'statement', icon: FileSpreadsheet, name: 'Statement file', where: 'Any bank', how: 'Drop a CSV statement and Kash checks it line by line.', status: 'works' as const },
  { id: 'mono', icon: Building2, name: 'Mono Connect', where: 'Nigeria', how: 'Read-only link through your bank’s own consent screen.', status: 'soon' as const },
  { id: 'plaid', icon: Globe2, name: 'Plaid', where: 'US, UK, Europe', how: 'Read-only link through your bank’s own consent screen.', status: 'soon' as const },
]

const EXAMPLE = `Debit Alert
Acct: 01******47
Amt: NGN5,000.00
Desc: POS/CORNER SHOP
Date: 07-12-2026 14:22
Avail Bal: NGN120,500.75

You spent £12.40 at Corner Cafe on 06/12/2026`

function ReviewRow({ x }: { x: BankItem }) {
  const s = useStore()
  const accounts = s.accounts.filter((a) => !a.archived)
  return (
    <div className={`bank-row ${x.duplicateOf ? 'dup' : ''}`}>
      <div className="bank-date tiny muted">{prettyDate(x.date)}</div>
      <div className="bank-main">
        <div className="bank-desc" title={x.raw}>{x.description}</div>
        <div className="bank-meta">
          <select className="select sm" value={x.accountId} onChange={(e) => s.updateBankItem(x.id, { accountId: e.target.value, accountGuessed: false })} aria-label="Account">
            {!x.accountId && <option value="">Which account?</option>}
            {accounts.map((a) => <option key={a.id} value={a.id}>{labelOf(s, a.id)}</option>)}
          </select>
          <select className="select sm" value={x.category} onChange={(e) => s.updateBankItem(x.id, { category: e.target.value })} aria-label="Category">
            {[...new Set([x.category, ...CATEGORIES])].map((c) => <option key={c}>{c}</option>)}
          </select>
          {x.duplicateOf && <span className="badge warn">Already in ledger?</span>}
        </div>
      </div>
      <div className="bank-amt">
        <div className={`num ${x.amount > 0 ? 'pos' : ''}`}>{money(x.amount, { sign: true })}</div>
        {x.original && <div className="tiny faint num">{moneyIn(x.original.amount * Math.sign(x.amount), x.original.currency)}</div>}
      </div>
      <div className="bank-acts">
        <button className="btn sm" disabled={!x.accountId} title={x.accountId ? 'Add to the ledger' : 'Pick an account first'} onClick={() => { s.acceptBankItems([x.id]); s.notify(`Added ${x.description}`, true) }}><Check size={13} /> Add</button>
        <button className="icon-btn" aria-label={`Skip ${x.description}`} title="Skip" onClick={() => s.skipBankItems([x.id])}><X size={14} /></button>
      </div>
    </div>
  )
}

export function Bank() {
  const s = useStore()
  const [text, setText] = useState('')
  const [syncing, setSyncing] = useState(false)
  const review = [...s.bankReview].sort((a, b) => b.date.localeCompare(a.date))
  const ready = review.filter((x) => x.accountId && !x.duplicateOf)
  const accounts = s.accounts.filter((a) => !a.archived)

  const read = () => {
    const n = s.addBankAlerts(text)
    s.notify(n ? `${n} new transaction${n === 1 ? '' : 's'} to review` : 'No new transactions in that. Already seen, or no amount Kash could read.')
    if (n) setText('')
  }

  return (
    <>
      <PageHeader title="Connect bank" sub="Bring money in and out without typing it." />

      <section className="card bank-banner">
        <div className="bb-copy">
          <span className="badge bb-beta">Beta</span>
          <h2 className="bb-title">Bring your bank activity in</h2>
          <ul className="bb-ticks">
            <li><Check size={14} /> Paste the alerts your bank already sends you</li>
            <li><Check size={14} /> Kash matches each one to the right account</li>
            <li><Check size={14} /> Nothing reaches your ledger until you say yes</li>
          </ul>
          <div className="bb-trust"><ShieldCheck size={14} /> Kashalo never asks for your bank password. Your data stays on this device.</div>
        </div>
        <OrbitArt />
      </section>

      <div className="grid g-split bank-cols" style={{ alignItems: 'start' }}>
        <section className="card stack">
          <div className="card-head">
            <h2 className="card-title"><ClipboardPaste size={15} className="title-ic" />Paste bank alerts</h2>
          </div>
          <textarea className="textarea bank-paste" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste one or many SMS or email alerts. Debit and credit, any bank, any currency." />
          <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
            <label className="small muted" htmlFor="bank-default">If the account isn’t clear, use</label>
            <select id="bank-default" className="select sm" value={s.bankDefaultAccount ?? ''} onChange={(e) => s.setBankDefaultAccount(e.target.value)}>
              <option value="">Ask me each time</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{labelOf(s, a.id)}</option>)}
            </select>
          </div>
          <div className="row" style={{ gap: 12, alignItems: 'center' }}>
            <button className="btn primary" disabled={!text.trim()} onClick={read}>Read alerts</button>
            {!text && <button className="link small" onClick={() => setText(EXAMPLE)}>Try an example</button>}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Ways in</h2>
            <span className="spacer" />
            <span className="tiny faint">{s.bankSyncedAt ? `Checked ${ago(s.bankSyncedAt)}` : 'Not checked yet'}</span>
            <button className="icon-btn" aria-label="Check now" title="Check now" onClick={() => { setSyncing(true); const n = s.syncBank(); setTimeout(() => setSyncing(false), 400); s.notify(n ? `${n} new to review` : 'Nothing new') }}><RefreshCw size={14} className={syncing ? 'spin' : ''} /></button>
          </div>
          <div className="provider-list">
            {PROVIDERS.map((p) => {
              const open = p.id === 'statement' ? () => s.setPage('statements') : undefined
              const Row = open ? 'button' : 'div'
              return (
                <Row key={p.id} className={`provider-row ${p.status} ${open ? 'tap' : ''}`} onClick={open}>
                  <span className="bk-ic-wrap"><p.icon size={16} /></span>
                  <div className="bk-text">
                    <div className="bk-title">{p.name} <span className="tiny faint">· {p.where}</span></div>
                    <div className="tiny muted">{p.how}</div>
                  </div>
                  {p.status === 'works' ? <span className="badge good">Ready</span> : <span className="badge" title="Needs a Kashalo server, which isn’t live yet">Coming soon</span>}
                </Row>
              )
            })}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title"><Inbox size={15} className="title-ic" />To review</h2>
          <span className="hint">{review.length ? `${review.length} waiting` : 'Nothing waiting'}</span>
          <span className="spacer" />
          {ready.length > 1 && <button className="btn sm primary" onClick={() => { const n = s.acceptBankItems(ready.map((x) => x.id)); s.notify(`Added ${n} to the ledger`, true) }}><Check size={13} /> Add {ready.length}</button>}
        </div>
        {review.length === 0 ? (
          <Empty title="All caught up">Read some alerts and they wait here for a yes before reaching your ledger.</Empty>
        ) : (
          <div className="bank-list">{review.map((x) => <ReviewRow key={x.id} x={x} />)}</div>
        )}
      </section>
    </>
  )
}

/** Generic bank tiles circling the Kashalo mark. Flat fills only, no real bank marks. */
function OrbitArt() {
  const tiles = [
    { a: -150, r: 92, c: 'var(--accent)' },
    { a: -60, r: 92, c: 'var(--good)' },
    { a: 20, r: 92, c: 'var(--warn)' },
    { a: 110, r: 92, c: 'var(--ink-2)' },
    { a: -105, r: 56, c: 'var(--ink-3)' },
    { a: 70, r: 56, c: 'var(--accent)' },
  ]
  return (
    <svg className="bb-art" viewBox="-130 -110 260 220" role="img" aria-label="Bank accounts linked around Kashalo">
      <circle r="92" fill="none" stroke="var(--line-strong)" strokeDasharray="3 5" />
      <circle r="56" fill="none" stroke="var(--line)" />
      <g className="bb-orbit">
        {tiles.map((t, i) => {
          const x = Math.cos((t.a * Math.PI) / 180) * t.r
          const y = Math.sin((t.a * Math.PI) / 180) * t.r
          const sz = t.r > 60 ? 30 : 24
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              <g className="bb-tile">
                <rect x={-sz / 2} y={-sz / 2} width={sz} height={sz} rx={sz * 0.3} fill="var(--sunken)" stroke="var(--line-strong)" />
                <g fill={t.c} transform={`scale(${sz / 30})`}>
                  <path d="M0 -8 L8 -3.5 H-8 Z" />
                  <rect x="-6.5" y="-2.5" width="2.4" height="7" rx=".6" />
                  <rect x="-1.2" y="-2.5" width="2.4" height="7" rx=".6" />
                  <rect x="4.1" y="-2.5" width="2.4" height="7" rx=".6" />
                  <rect x="-8" y="5.5" width="16" height="2.4" rx=".8" />
                </g>
              </g>
            </g>
          )
        })}
      </g>
      <rect x="-24" y="-24" width="48" height="48" rx="14" fill="var(--ink)" />
      <text x="0" y="1" textAnchor="middle" dominantBaseline="central" fontSize="22" fontWeight="700" fill="var(--surface)">K</text>
    </svg>
  )
}
