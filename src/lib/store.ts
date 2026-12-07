import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Account, EntrySource, LoadedStatement, Loan, NoteState, Page, Settlement, StatementFlag, Transaction } from './types'
import { buildSampleData } from './sampleData'
import { applySettlement } from './finance'
import { parseNote, fingerprint, type NoteEntry } from './noteParser'
import { buildStatement } from './statement'
import { setFormatCurrency, todayISO, uid } from './format'

interface Data {
  accounts: Account[]
  transactions: Transaction[]
  loans: Loan[]
  settlements: Settlement[]
  note: NoteState
  statement: LoadedStatement | null
}

export interface Toast {
  id: string
  text: string
  undoable?: boolean
}

/** The person using Kashalo on this device. Kept in the browser until there is a server to sign in to. */
export interface Profile {
  firstName: string
  lastName: string
  email: string
}

interface State extends Data {
  profile: Profile | null
  setProfile: (p: Profile | null) => void
  /** Left sidebar folded down to an icon rail. */
  navCollapsed: boolean
  toggleNav: () => void
  /** A search handed to the Ledger from Home's search bar; not saved. */
  ledgerQuery: string
  setLedgerQuery: (q: string) => void
  currency: string
  theme: 'system' | 'light' | 'dark'
  page: Page
  /** The last page that was not the full-screen chat, to return to when it is docked. */
  lastPage: Page
  history: Data[]
  toast: Toast | null

  setPage: (p: Page) => void
  setCurrency: (c: string) => void
  setTheme: (t: State['theme']) => void
  notify: (text: string, undoable?: boolean) => void
  dismissToast: () => void
  undo: () => void
  /** Saves a snapshot so the next change can be undone. */
  checkpoint: () => void

  addAccount: (a: Omit<Account, 'id'>) => Account
  updateAccount: (id: string, patch: Partial<Account>) => void
  archiveAccount: (id: string) => void

  addTransaction: (t: Omit<Transaction, 'id'>) => Transaction
  updateTransaction: (id: string, patch: Partial<Transaction>) => void
  deleteTransaction: (id: string) => void

  addLoan: (l: Omit<Loan, 'id' | 'repaid' | 'status'> & Partial<Pick<Loan, 'repaid' | 'status'>>) => Loan
  updateLoan: (id: string, patch: Partial<Loan>) => void
  deleteLoan: (id: string) => void
  markLoansBalanced: (ids: string[]) => void
  reopenLoan: (id: string) => void
  /** Records money actually sent from -> to and closes the loans it pays off. */
  settle: (fromId: string, toId: string, amount: number, note?: string, date?: string) => Settlement

  setNoteText: (text: string) => void
  /** Turns note lines into to-dos. Pass fingerprints to import only some lines. */
  importNote: (only?: string[], source?: EntrySource) => { loans: number; repayments: number }

  loadStatement: (accountId: string, fileName: string, text: string) => LoadedStatement
  resolveFlag: (rowId: string, action: 'record' | 'import' | 'ignore') => void
  clearStatement: () => void

  resetToSample: () => void
  clearAll: () => void
  replaceData: (d: Partial<Data>) => void
}

function sampleData(): Data {
  const s = buildSampleData()
  const sampleLoaded = parseNote(s.note.text, s.accounts)
    .filter((e) => e.kind === 'loan')
    .slice(0, 3)
    .map((e) => e.fingerprint)
  return { ...s, note: { ...s.note, imported: sampleLoaded }, statement: null }
}

const snapshot = (s: State): Data => ({
  accounts: s.accounts,
  transactions: s.transactions,
  loans: s.loans,
  settlements: s.settlements,
  note: s.note,
  statement: s.statement,
})

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...sampleData(),
      profile: null,
      setProfile: (profile) => set({ profile }),
      navCollapsed: false,
      toggleNav: () => set((s) => ({ navCollapsed: !s.navCollapsed })),
      ledgerQuery: '',
      setLedgerQuery: (ledgerQuery) => set({ ledgerQuery }),
      currency: 'USD',
      theme: 'system',
      page: 'overview',
      lastPage: 'overview',
      history: [],
      toast: null,

      setPage: (page) => set((s) => ({ page, lastPage: page === 'new' ? s.lastPage : page })),
      setCurrency: (currency) => {
        setFormatCurrency(currency)
        set({ currency })
      },
      setTheme: (theme) => set({ theme }),
      notify: (text, undoable = false) => set({ toast: { id: uid('toast'), text, undoable } }),
      dismissToast: () => set({ toast: null }),
      checkpoint: () => set((s) => ({ history: [...s.history.slice(-19), snapshot(s)] })),
      undo: () => {
        const h = get().history
        const last = h[h.length - 1]
        if (!last) return
        set({ ...last, history: h.slice(0, -1), toast: { id: uid('toast'), text: 'Undone' } })
      },

      addAccount: (a) => {
        const acc = { ...a, id: uid('acc') }
        get().checkpoint()
        set((s) => ({ accounts: [...s.accounts, acc] }))
        return acc
      },
      updateAccount: (id, patch) => set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),
      archiveAccount: (id) => {
        get().checkpoint()
        set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? { ...a, archived: true } : a)) }))
      },

      addTransaction: (t) => {
        const tx = { ...t, id: uid('t') }
        get().checkpoint()
        set((s) => ({ transactions: [...s.transactions, tx] }))
        return tx
      },
      updateTransaction: (id, patch) => set((s) => ({ transactions: s.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      deleteTransaction: (id) => {
        get().checkpoint()
        set((s) => ({ transactions: s.transactions.filter((t) => t.id !== id) }))
      },

      addLoan: (l) => {
        const loan: Loan = { repaid: 0, status: 'open', ...l, id: uid('l') }
        get().checkpoint()
        set((s) => ({ loans: [...s.loans, loan] }))
        return loan
      },
      updateLoan: (id, patch) => set((s) => ({ loans: s.loans.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
      deleteLoan: (id) => {
        get().checkpoint()
        set((s) => ({ loans: s.loans.filter((l) => l.id !== id) }))
      },
      markLoansBalanced: (ids) => {
        get().checkpoint()
        const date = todayISO()
        const set_ = new Set(ids)
        const affected = get().loans.filter((l) => set_.has(l.id) && l.status === 'open')
        // Record a repayment per loan so balances move the way the real money did.
        const settlements: Settlement[] = affected.map((l) => ({
          id: uid('s'),
          date,
          fromId: l.borrowerId,
          toId: l.lenderId,
          amount: +(l.amount - l.repaid).toFixed(2),
          loanIds: [l.id],
        }))
        set((s) => ({
          loans: s.loans.map((l) => (set_.has(l.id) ? { ...l, repaid: l.amount, status: 'balanced', balancedAt: date } : l)),
          settlements: [...s.settlements, ...settlements.filter((x) => x.amount > 0)],
        }))
      },
      reopenLoan: (id) => {
        get().checkpoint()
        set((s) => ({
          loans: s.loans.map((l) => (l.id === id ? { ...l, status: 'open', repaid: 0, balancedAt: undefined } : l)),
          settlements: s.settlements.filter((x) => !(x.loanIds.length === 1 && x.loanIds[0] === id)),
        }))
      },
      settle: (fromId, toId, amount, note, date = todayISO()) => {
        get().checkpoint()
        const { loans, loanIds } = applySettlement(get().loans, fromId, toId, amount, date)
        const st: Settlement = { id: uid('s'), date, fromId, toId, amount: +amount.toFixed(2), loanIds, note }
        set((s) => ({ loans, settlements: amount > 0 ? [...s.settlements, st] : s.settlements }))
        return st
      },

      setNoteText: (text) => set((s) => ({ note: { ...s.note, text, updatedAt: todayISO() } })),
      importNote: (only, source = 'note') => {
        const s = get()
        const entries = parseNote(s.note.text, s.accounts).filter(
          (e): e is Exclude<NoteEntry, { kind: 'unclear' }> =>
            e.kind !== 'unclear' && !s.note.imported.includes(e.fingerprint) && (!only || only.includes(e.fingerprint)),
        )
        if (!entries.length) return { loans: 0, repayments: 0 }
        s.checkpoint()
        let loans = [...s.loans]
        const settlements = [...s.settlements]
        let nLoans = 0
        let nRepay = 0
        for (const e of entries) {
          if (e.kind === 'loan') {
            loans.push({ id: uid('l'), date: e.date, lenderId: e.lenderId, borrowerId: e.borrowerId, amount: e.amount, repaid: 0, reason: e.reason, mode: e.mode, status: 'open', source })
            nLoans++
          } else {
            const r = applySettlement(loans, e.fromId, e.toId, e.amount, e.date)
            loans = r.loans
            settlements.push({ id: uid('s'), date: e.date, fromId: e.fromId, toId: e.toId, amount: e.amount, loanIds: r.loanIds, note: e.reason })
            nRepay++
          }
        }
        set({ loans, settlements, note: { ...s.note, imported: [...s.note.imported, ...entries.map((e) => e.fingerprint)] } })
        return { loans: nLoans, repayments: nRepay }
      },

      loadStatement: (accountId, fileName, text) => {
        const s = get()
        const st = buildStatement(accountId, fileName, text, s)
        set({ statement: st })
        return st
      },
      resolveFlag: (rowId, action) => {
        const s = get()
        const st = s.statement
        if (!st) return
        const flag = st.flags.find((f) => f.rowId === rowId)
        const row = st.rows.find((r) => r.id === rowId)
        if (!flag || !row) return
        s.checkpoint()
        let handled: StatementFlag['handled'] = 'ignored'
        if (action === 'record' && flag.proposal) {
          set((x) => ({ loans: [...x.loans, { ...flag.proposal!, id: uid('l'), repaid: 0, status: 'open' }] }))
          handled = 'recorded'
        } else if (action === 'import') {
          set((x) => ({
            transactions: [
              ...x.transactions,
              { id: uid('t'), date: row.date, accountId: st.accountId, amount: row.amount, description: row.description, category: row.category, kind: row.amount < 0 ? 'expense' : 'income', source: 'statement' },
            ],
          }))
          handled = 'imported'
        }
        set((x) => ({
          statement: x.statement && { ...x.statement, flags: x.statement.flags.map((f) => (f.rowId === rowId ? { ...f, handled } : f)) },
        }))
      },
      clearStatement: () => set({ statement: null }),

      resetToSample: () => {
        get().checkpoint()
        set({ ...sampleData() })
      },
      clearAll: () => {
        get().checkpoint()
        set({ accounts: [], transactions: [], loans: [], settlements: [], note: { text: '', imported: [], updatedAt: todayISO() }, statement: null })
      },
      replaceData: (d) => {
        get().checkpoint()
        set(d)
      },
    }),
    {
      name: 'kashalo:data:v1',
      partialize: (s) => ({ ...snapshot(s), currency: s.currency, theme: s.theme, profile: s.profile, navCollapsed: s.navCollapsed }),
      onRehydrateStorage: () => (s) => {
        if (s) setFormatCurrency(s.currency)
      },
    },
  ),
)

export { fingerprint }
