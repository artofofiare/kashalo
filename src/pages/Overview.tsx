import { ArrowRight, Check } from 'lucide-react'
import { useStore } from '../lib/store'
import { balances, monthlyCashflow, netWorth, netWorthSeries, openLoans, outstanding, pairwiseTransfers, spendingByCategory } from '../lib/finance'
import { addDays, money, prettyDate, todayISO } from '../lib/format'
import { PageHeader } from '../components/PageHeader'
import { AllocationBars, CashflowChart, CategoryBars, NetWorthChart } from '../components/charts'
import { AccountChip, AskKash, Empty } from '../components/ui'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export function Overview() {
  const s = useStore()
  const nw = netWorth(s)
  const nw30 = netWorth(s, addDays(todayISO(), -30))
  const change = nw - nw30
  const series = netWorthSeries(s)
  const bal = balances(s)
  const open = openLoans(s.loans)
  const owedTotal = open.reduce((x, l) => x + outstanding(l), 0)
  const transfers = pairwiseTransfers(s.loans).filter((t) => t.amount > 0)
  const cats = spendingByCategory(s)
  const monthSpend = cats.reduce((x, c) => x + c.total, 0)
  const recent = [...s.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)

  return (
    <>
      <PageHeader title={greeting()} sub={new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} />

      <div className="grid g-hero">
        <section className="card">
          <div className="row">
            <div>
              <div className="eyebrow">Net worth</div>
              <div className="hero-number num" style={{ marginTop: 6 }}>{money(nw, { cents: false })}</div>
              <div className={`delta ${change >= 0 ? 'up' : 'down'}`} style={{ marginTop: 6 }}>
                {money(change, { sign: true, cents: false })} <span className="faint" style={{ fontWeight: 500 }}>in the last 30 days</span>
              </div>
            </div>
            <span className="spacer" />
            <div style={{ textAlign: 'right' }}>
              <div className="eyebrow">Spent this month</div>
              <div className="display num" style={{ fontSize: 26, marginTop: 6 }}>{money(monthSpend, { cents: false })}</div>
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            <NetWorthChart data={series} height={190} />
          </div>
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="card-head">
            <h2 className="card-title">To balance</h2>
            <span className="hint">{open.length} open · {money(owedTotal)}</span>
          </div>
          {transfers.length === 0 ? (
            <Empty title="All square">Every account is balanced.</Empty>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {transfers.slice(0, 3).map((t) => (
                <div className="transfer" key={t.fromId + t.toId} style={{ padding: '11px 13px', flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <div className="row small" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <AccountChip id={t.fromId} /> <ArrowRight size={13} className="arrow" /> <AccountChip id={t.toId} />
                  </div>
                  <div className="row">
                    <div className="amt num" style={{ fontSize: 20 }}>{money(t.amount)}</div>
                    <span className="tiny faint">{t.loanIds.length} loan{t.loanIds.length === 1 ? '' : 's'}</span>
                    <span className="spacer" />
                    <button className="btn sm" title="Mark as sent" onClick={() => { s.settle(t.fromId, t.toId, t.amount); s.notify(`Marked ${money(t.amount)} as sent`, true) }}>
                      <Check size={13} /> Sent
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="row" style={{ marginTop: 'auto', paddingTop: 14 }}>
            <AskKash prompt="What do I need to send today to balance everything?" label="Plan with Kash" />
            <span className="spacer" />
            <button className="btn sm ghost" onClick={() => s.setPage('balance')}>Open balance <ArrowRight size={13} /></button>
          </div>
        </section>
      </div>

      <div className="grid g-2" style={{ marginTop: 18 }}>
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Where your money lives</h2>
            <span className="hint">By account</span>
          </div>
          <AllocationBars accounts={s.accounts} balances={bal} />
        </section>
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Spending this month</h2>
            <span className="hint">By category</span>
          </div>
          {cats.length ? <CategoryBars data={cats} /> : <Empty title="No spending yet" />}
        </section>
      </div>

      <div className="grid g-hero" style={{ marginTop: 18 }}>
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Income and spending</h2>
            <span className="hint">Last six months</span>
          </div>
          <CashflowChart data={monthlyCashflow(s, 6)} />
        </section>
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Recent activity</h2>
            <span className="spacer" />
            <button className="btn sm ghost" onClick={() => s.setPage('ledger')}>Ledger <ArrowRight size={13} /></button>
          </div>
          <div className="list">
            {recent.map((t) => (
              <div className="list-row" key={t.id}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 550, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.description}</div>
                  <div className="tiny faint row" style={{ gap: 6 }}>{prettyDate(t.date)} · <AccountChip id={t.accountId} muted /></div>
                </div>
                <div className={`num ${t.amount > 0 ? 'amount-pos' : ''}`} style={{ fontWeight: 600 }}>{money(t.amount, { sign: true })}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  )
}
