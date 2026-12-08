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
      <PageHeader
        title={<span className="row" style={{ gap: 8, alignItems: 'center', display: 'inline-flex' }}>Connect your bank <span className="badge brass">Beta</span></span>}
        sub="Bring money in and out without typing it. Kash reads what your bank already sends you, on this device."
      />

      <div className="grid g-hero" style={{ alignItems: 'start' }}>
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <h2 className="card-title"><Inbox size={15} className="title-ic" />To review</h2>
              <span className="hint">{review.length ? `${review.length} waiting` : 'Nothing waiting'}</span>
              <span className="spacer" />
              {ready.length > 1 && <button className="btn sm primary" onClick={() => { const n = s.acceptBankItems(ready.map((x) => x.id)); s.notify(`Added ${n} to the ledger`, true) }}><Check size={13} /> Add {ready.length}</button>}
            </div>
            {review.length === 0 ? (
              <Empty title="All caught up">Paste bank alerts below and they’ll wait here for a yes before reaching your ledger.</Empty>
            ) : (
              <div className="bank-list">{review.map((x) => <ReviewRow key={x.id} x={x} />)}</div>
            )}
          </section>

          <section className="card stack">
            <div className="card-head">
              <h2 className="card-title"><ClipboardPaste size={15} className="title-ic" />Paste bank alerts</h2>
              <span className="spacer" />
              {!text && <button className="btn sm ghost" onClick={() => setText(EXAMPLE)}>Try an example</button>}
            </div>
            <textarea className="textarea bank-paste" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste one or many SMS or email alerts. Debit and credit, any bank, any currency." />
            <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
              <label className="small muted" htmlFor="bank-default">When it’s not clear, use</label>
              <select id="bank-default" className="select sm" style={{ width: 'auto' }} value={s.bankDefaultAccount ?? ''} onChange={(e) => s.setBankDefaultAccount(e.target.value)}>
                <option value="">Ask me each time</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{labelOf(s, a.id)}</option>)}
              </select>
              <span className="spacer" />
              <button className="btn primary" disabled={!text.trim()} onClick={read}>Read alerts</button>
            </div>
            <div className="tiny faint">Kash matches the account from the last digits or the bank’s name in the alert. Add the last 4 digits to an account to help it.</div>
          </section>
        </div>

        <div className="stack">
          <section className="card bank-safe">
            <ShieldCheck size={18} />
            <div>
              <div className="bk-title">Your bank login stays yours</div>
              <div className="small muted">Kash never asks for bank passwords or PINs and never signs in to your bank apps. Bank links, when they arrive, are read-only and go through your bank’s own consent screen.</div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2 className="card-title">Ways in</h2>
              <span className="spacer" />
              <span className="tiny muted">{s.bankSyncedAt ? `Checked ${ago(s.bankSyncedAt)}` : 'Not checked yet'}</span>
              <button className="icon-btn" aria-label="Check now" title="Check now" onClick={() => { setSyncing(true); const n = s.syncBank(); setTimeout(() => setSyncing(false), 400); s.notify(n ? `${n} new to review` : 'Nothing new') }}><RefreshCw size={14} className={syncing ? 'spin' : ''} /></button>
            </div>
            <div className="provider-list">
              {PROVIDERS.map((p) => (
                <div key={p.id} className={`provider-row ${p.status}`}>
                  <p.icon size={16} className="bk-ic" />
                  <div className="bk-text">
                    <div className="bk-title">{p.name} <span className="tiny faint">· {p.where}</span></div>
                    <div className="tiny muted">{p.how}</div>
                  </div>
                  {p.status === 'works' ? (
                    p.id === 'statement' ? <button className="btn sm" onClick={() => s.setPage('statements')}>Open</button> : <span className="badge good">Works now</span>
                  ) : (
                    <span className="badge" title="Needs a Kashalo server, which isn’t live yet">Coming soon</span>
                  )}
                </div>
              ))}
            </div>
            <div className="tiny faint" style={{ marginTop: 10 }}>Kash checks for new items every 30 minutes while Kashalo is open. Bank links need a server, so they come later.</div>
          </section>
        </div>
      </div>
    </>
  )
}
