import type { Account, Loan, Settlement, Transaction } from './types'
import { todayISO } from './format'
import { loanApplied } from './finance'

/**
 * Lines the Ledger shows that nobody typed: an account's opening balance, and both sides of every
 * transfer marked sent. They come from the accounts, loans and settlements themselves, so balances
 * never count them twice; transfers are kind 'transfer', so spending and income totals skip them.
 */
export interface AutoEntry extends Transaction {
  auto: 'opening' | 'sent' | 'received' | 'lent' | 'borrowed'
  /** The account, settlement or loan this line comes from. */
  refId: string
}

export const isAuto = (t: Transaction): t is AutoEntry => 'auto' in t

export function autoEntries(s: { accounts: Account[]; transactions: Pick<Transaction, 'accountId' | 'date'>[]; loans: Loan[]; settlements: Settlement[] }, nameOf: (id: string) => string = (id) => s.accounts.find((a) => a.id === id)?.name ?? 'another account'): AutoEntry[] {
  const out: AutoEntry[] = []
  const firstSeen = new Map<string, string>()
  const seen = (id: string, d: string) => { const f = firstSeen.get(id); if (!f || d < f) firstSeen.set(id, d) }
  for (const t of s.transactions) seen(t.accountId, t.date)
  for (const l of s.loans) { seen(l.lenderId, l.date); seen(l.borrowerId, l.date) }
  for (const x of s.settlements) { seen(x.fromId, x.date); seen(x.toId, x.date) }

  for (const a of s.accounts) {
    if (!a.openingBalance) continue
    out.push({
      id: `auto:open:${a.id}`, auto: 'opening', refId: a.id,
      date: a.openedAt ?? firstSeen.get(a.id) ?? todayISO(),
      accountId: a.id, amount: a.openingBalance, description: 'Opening balance', category: 'Opening balance', kind: 'income', source: 'manual',
    })
  }
  for (const x of s.settlements) {
    out.push(
      { id: `auto:sent:${x.id}`, auto: 'sent', refId: x.id, date: x.date, accountId: x.fromId, amount: -x.amount, description: `Sent to ${nameOf(x.toId)}${x.note ? ` · ${x.note}` : ''}`, category: 'Transfer', kind: 'transfer', source: 'manual' },
      { id: `auto:recv:${x.id}`, auto: 'received', refId: x.id, date: x.date, accountId: x.toId, amount: x.amount, description: `From ${nameOf(x.fromId)}${x.note ? ` · ${x.note}` : ''}`, category: 'Transfer', kind: 'transfer', source: 'manual' },
    )
  }
  for (const l of s.loans) {
    if (!loanApplied(l)) continue
    const why = l.reason ? ` · ${l.reason}` : ''
    out.push({ id: `auto:lent:${l.id}`, auto: 'lent', refId: l.id, date: l.date, accountId: l.lenderId, amount: -l.amount, description: `${l.mode === 'covered' ? 'Paid for' : 'Lent to'} ${nameOf(l.borrowerId)}${why}`, category: 'Transfer', kind: 'transfer', source: 'manual' })
    if (l.mode === 'transfer') out.push({ id: `auto:borrow:${l.id}`, auto: 'borrowed', refId: l.id, date: l.date, accountId: l.borrowerId, amount: l.amount, description: `Borrowed from ${nameOf(l.lenderId)}${why}`, category: 'Transfer', kind: 'transfer', source: 'manual' })
  }
  return out
}
