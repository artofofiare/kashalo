import { beforeEach, describe, expect, it } from 'vitest'

// The store persists to localStorage; give the runner a small stand-in.
const mem = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
}

const { useStore } = await import('../store')
const { balances } = await import('../finance')
const { autoEntries } = await import('../ledgerFeed')
const { parseNoteLine } = await import('../noteParser')

const fresh = () => {
  const s = useStore.getState()
  s.clearAll()
  const a = s.addAccount({ name: 'Everyday', institution: '', kind: 'checking', purpose: '', categories: [], openingBalance: 500, aliases: [], colorSlot: 1 })
  const b = s.addAccount({ name: 'Bills', institution: '', kind: 'checking', purpose: '', categories: [], openingBalance: 300, aliases: [], colorSlot: 2 })
  return { a, b }
}

describe('shared note → Queue → Mark sent', () => {
  beforeEach(() => mem.clear())

  it('opening balances show in the ledger as income, without changing balances', () => {
    const { a, b } = fresh()
    const s = useStore.getState()
    const auto = autoEntries(s).filter((x) => x.auto === 'opening')
    expect(auto.map((x) => [x.accountId, x.amount, x.kind, x.description])).toEqual([[a.id, 500, 'income', 'Opening balance'], [b.id, 300, 'income', 'Opening balance']])
    expect(balances(s)).toEqual({ [a.id]: 500, [b.id]: 300 })
  })

  it('a queued loan waits on Balance and moves nothing until marked sent', () => {
    const { a, b } = fresh()
    useStore.getState().setNoteText('– 2026-12-07 Bills -> Everyday 50 for lunch')
    const r = useStore.getState().importNote()
    expect(r.loans).toBe(1)
    let s = useStore.getState()
    expect(s.loans[0].status).toBe('open')
    expect(balances(s)).toEqual({ [a.id]: 500, [b.id]: 300 })
    expect(autoEntries(s).filter((x) => x.kind === 'transfer')).toHaveLength(0)

    s.markLoansBalanced([s.loans[0].id])
    s = useStore.getState()
    // Bills lent 50 and Everyday sent it back: both sides land where they started.
    expect(balances(s)).toEqual({ [a.id]: 500, [b.id]: 300 })
    const lines = autoEntries(s).filter((x) => x.kind === 'transfer').map((x) => [x.auto, x.accountId, x.amount])
    expect(lines).toEqual(expect.arrayContaining([['sent', a.id, -50], ['received', b.id, 50], ['lent', b.id, -50], ['borrowed', a.id, 50]]))
  })

  it('a covered cost ends up as the borrower’s spend once paid back', () => {
    const { a, b } = fresh()
    useStore.getState().setNoteText('2026-12-07 Bills paid 20 for Everyday (streaming)')
    useStore.getState().importNote()
    const s = useStore.getState()
    s.markLoansBalanced([s.loans[0].id])
    expect(balances(useStore.getState())).toEqual({ [a.id]: 480, [b.id]: 300 })
  })

  it('money in from the note waits on Balance, then posts to the ledger when received', () => {
    const { a } = fresh()
    useStore.getState().setNoteText('2026-12-06 Salary 1,000 came into Everyday')
    const r = useStore.getState().importNote()
    expect(r.inflows).toBe(1)
    let s = useStore.getState()
    expect(s.bankReview).toHaveLength(1)
    expect(s.bankReview[0]).toMatchObject({ accountId: a.id, amount: 1000, source: 'note', date: '2026-12-06' })
    expect(balances(s)[a.id]).toBe(500)
    s.acceptBankItems([s.bankReview[0].id])
    s = useStore.getState()
    expect(s.bankReview).toHaveLength(0)
    expect(balances(s)[a.id]).toBe(1500)
    expect(s.transactions.at(-1)).toMatchObject({ kind: 'income', amount: 1000, source: 'note', description: 'Salary' })
  })

  it('reads dashes at the start of a line, and inflow wording', () => {
    const accounts = [{ id: 'e', name: 'Everyday', institution: '', kind: 'checking' as const, purpose: '', categories: [], openingBalance: 0, aliases: [], colorSlot: 1 }]
    expect(parseNoteLine('– Client paid 300 into Everyday', accounts)).toMatchObject({ kind: 'inflow', accountId: 'e', amount: 300 })
    expect(parseNoteLine('— Refund 25 to Everyday', accounts)).toMatchObject({ kind: 'inflow', reason: 'Refund' })
  })
})
