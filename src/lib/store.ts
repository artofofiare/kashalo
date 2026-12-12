import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Bank } from './banks'
import { allBanks, customBank } from './banks'
import type { Account, BankItem, Bill, Contact, EntrySource, ForeignAmount, FxSetting, Goal, Income, Limit, LoadedStatement, Loan, NoteEdit, NoteState, Page, Plan, Settlement, ShareStatus, StatementFlag, Transaction } from './types'
import { accountLabel, adviseAll, autoAssign, moveAccount, shareKey, splitIncome } from './plan'
import { SAMPLE_CONTACTS, buildSampleData } from './sampleData'
import { applySettlement } from './finance'
import { parseNote, fingerprint, type NoteEntry, type NoteOptions } from './noteParser'
import { buildStatement } from './statement'
import { DEFAULT_RATES, rateBetween, setFormatCurrency, todayISO, uid } from './format'
import { fetchLiveRates, ratesStale } from './rates'
import { dueAfter, nextDue } from './bills'
import { parseAlerts, toReviewItems } from './bankAlerts'
import { guessCategory } from './categories'

export interface Data {
  accounts: Account[]
  transactions: Transaction[]
  loans: Loan[]
  settlements: Settlement[]
  note: NoteState
  statement: LoadedStatement | null
  /** The active percentage plan, or none yet. */
  plan: Plan | null
  incomes: Income[]
  /** A second currency used in notes and income, with its rate. */
  fx: FxSetting | null
  contacts: Contact[]
  /** Banks the user added because they weren't in the list. */
  banks: Bank[]
  bills: Bill[]
  /** Payee keys of suggested bills the person said no to. */
  billsDismissed: string[]
  limits: Limit[]
  goals: Goal[]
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
  /** Small square picture as a data URL. */
  avatar?: string
  /** ISO 3166 two-letter code. */
  country?: string
  about?: string
  /** When this profile was made on this device (YYYY-MM-DD). */
  since?: string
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
  /** The page before this one, for Back buttons; not saved. */
  prevPage: Page | null
  /** When the rates last came from the live service; null if never. */
  ratesUpdatedAt: string | null
  /** Keep rates live (refreshed every few hours). Off once a rate is set by hand. */
  ratesLive: boolean
  setRatesLive: (on: boolean) => void
  /** Fetches live rates if they're stale (or `force`). Keeps the last rates when offline. */
  refreshRates: (force?: boolean) => Promise<'updated' | 'fresh' | 'offline' | 'manual'>
  /** Something to scroll to and flash once its page opens, e.g. "loan:l_12". Not saved. */
  focus: string | null
  goTo: (p: Page, focus: string) => void
  clearFocus: () => void
  setCurrency: (c: string) => void
  /** The currency amounts are shown in. Stored amounts stay in `currency`. */
  displayCurrency: string
  setDisplayCurrency: (c: string) => void
  /** Units of each currency per 1 US dollar. */
  rates: Record<string, number>
  /** Sets how many `code` make 1 of the main currency. */
  setRate: (code: string, perMain: number) => void
  setTheme: (t: State['theme']) => void
  notify: (text: string, undoable?: boolean) => void
  dismissToast: () => void
  undo: () => void
  /** Saves a snapshot so the next change can be undone. */
  checkpoint: () => void

  addAccount: (a: Omit<Account, 'id'>, bucketId?: string) => Account
  updateAccount: (id: string, patch: Partial<Account>) => void
  archiveAccount: (id: string) => void
  /** Brings an archived account back, sorted into a plan bucket again. */
  restoreAccount: (id: string) => void

  addTransaction: (t: Omit<Transaction, 'id'>) => Transaction
  /** Many at once, as one undo step. */
  addTransactions: (t: Omit<Transaction, 'id'>[]) => number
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
  /** Saves a fix to how a note line was read. If the line is already a to-do, that loan follows. */
  setNoteEdit: (fp: string, edit: NoteEdit | null) => void
  /** Turns note lines into to-dos. Pass fingerprints to import only some lines. */
  importNote: (only?: string[], source?: EntrySource) => { loans: number; repayments: number; inflows: number }

  loadStatement: (accountId: string, fileName: string, text: string) => LoadedStatement
  resolveFlag: (rowId: string, action: 'record' | 'import' | 'ignore') => void
  clearStatement: () => void

  setPlan: (p: Plan | null) => void
  /** Which "choose your plan" view is open, if any. Not saved. */
  planSetup: null | 'choose' | 'kash' | 'build'
  /** The plan chooser has been offered once on first run. */
  planPrompted: boolean
  /** What they use Kashalo for, from onboarding. */
  uses: string[]
  setUses: (u: string[]) => void
  /** The quiet "save your data" card was closed. */
  saveNudgeDismissed: boolean
  /** The first-visit welcome has been answered on this device. */
  welcomed: boolean
  setWelcomed: () => void
  dismissSaveNudge: () => void
  /** List or cards, remembered per section. */
  views: Record<string, 'list' | 'cards'>
  setView: (key: string, v: 'list' | 'cards') => void
  setPlanSetup: (v: State['planSetup']) => void
  addContact: (c: Omit<Contact, 'id'>) => Contact
  updateContact: (id: string, patch: Partial<Contact>) => void
  /** Removes a contact; entries that named them keep their amounts and lose the name. */
  removeContact: (id: string) => void
  /** Moves an account into one bucket of the plan (and out of any other). */
  assignAccount: (accountId: string, bucketId: string) => void
  addBank: (name: string) => Bank
  setFx: (fx: FxSetting | null) => void
  /** Records income in an account and splits it by the plan into shares to send. */
  logIncome: (i: { amount: number; accountId: string; date?: string; original?: ForeignAmount; note?: string; contactId?: string; category?: string }) => Income | null
  /**
   * Updates one share. "sent" and "part" move `amount` (default: the advised send) from the
   * receiving account to the bucket's account and close loans the send nets off.
   */
  markShare: (incomeId: string, bucketId: string, status: ShareStatus, opts?: { amount?: number; note?: string }) => void
  deleteIncome: (id: string) => void

  addBill: (b: Omit<Bill, 'id'>) => Bill
  updateBill: (id: string, p: Partial<Bill>) => void
  removeBill: (id: string) => void
  /** Records a bill as paid: logs the spending from its account and moves it to the next due date. */
  payBill: (id: string, opts?: { log?: boolean; date?: string }) => void
  dismissBillSuggestion: (key: string) => void
  /** Browser/desktop reminders for bills, if the person allowed them. */
  billReminders: boolean
  setBillReminders: (on: boolean) => void
  /** Last day a reminder went out per bill/alert key, so each fires once a day. Not undoable. */
  notified: Record<string, string>
  markNotified: (key: string) => void

  /** Connect your bank (Beta). Pasted or forwarded alerts, kept so a sync can read them again. */
  bankInbox: string
  /** Transactions waiting for a yes before they reach the ledger. */
  bankReview: BankItem[]
  /** Fingerprints already queued, added or skipped, so nothing comes in twice. */
  bankSeen: string[]
  bankSyncedAt?: string
  /** The account alerts go to when Kash can't tell from the alert. */
  bankDefaultAccount?: string
  setBankDefaultAccount: (id: string) => void
  /** Adds pasted alerts to the inbox and syncs. Returns how many new items need review. */
  addBankAlerts: (text: string) => number
  /** Runs the sources that work today (the alerts inbox) and queues anything new. */
  syncBank: () => number
  updateBankItem: (id: string, patch: Partial<BankItem>) => void
  acceptBankItems: (ids: string[]) => number
  skipBankItems: (ids: string[]) => void
  setLimit: (l: Omit<Limit, 'id'> & { id?: string }) => void
  removeLimit: (id: string) => void
  setGoal: (g: Omit<Goal, 'id' | 'createdAt'> & { id?: string }) => void
  removeGoal: (id: string) => void

  resetToSample: () => void
  clearAll: () => void
  replaceData: (d: Partial<State>) => void
}

function sampleData(): Data {
  const s = buildSampleData()
  const sampleLoaded = parseNote(s.note.text, s.accounts)
    .filter((e) => e.kind === 'loan')
    .slice(0, 3)
    .map((e) => e.fingerprint)
  return { ...s, note: { ...s.note, imported: sampleLoaded }, statement: null, plan: null, incomes: [], fx: null, contacts: SAMPLE_CONTACTS, banks: [], bills: [], billsDismissed: [], limits: [], goals: [] }
}

/** What the note parser needs from the store: bucket names (for "Rewards owes Growth") and the second currency. */
export function noteOptions(s: Pick<Data, 'plan' | 'fx'> & { note?: NoteState; currency?: string; rates?: Record<string, number> }): NoteOptions & { edits?: Record<string, NoteEdit> } {
  return {
    fx: s.fx,
    main: s.currency,
    rates: s.rates,
    edits: s.note?.edits,
    buckets: s.plan?.buckets.filter((b) => b.accountIds[0]).map((b) => ({ name: b.name, accountId: b.accountIds[0] })) ?? [],
  }
}

/** Money is grouped by plan bucket whenever there is a plan. */
export const byPlan = (s: Pick<State, 'plan'>) => !!s.plan

/** An account's display name: "Bucket (Bank)" once there is a plan, the bank's own name before. */
export function labelOf(s: Pick<State, 'plan' | 'accounts'>, id: string) {
  return accountLabel(s.plan, s.accounts.find((a) => a.id === id))
}

/** Point the formatter at the display currency, converting from the main one. */
const applyFormat = (s: Pick<State, 'currency' | 'displayCurrency' | 'rates'>) => setFormatCurrency(s.displayCurrency || s.currency, rateBetween(s.rates ?? DEFAULT_RATES, s.currency, s.displayCurrency || s.currency))

/** A plan with every live account in exactly one bucket. */
const withAccounts = (plan: Plan, accounts: Account[]): Plan => ({ ...plan, buckets: autoAssign(plan.buckets, accounts) })

export const snapshot = (s: State): Data => ({
  accounts: s.accounts,
  transactions: s.transactions,
  loans: s.loans,
  settlements: s.settlements,
  note: s.note,
  statement: s.statement,
  plan: s.plan,
  incomes: s.incomes,
  fx: s.fx,
  contacts: s.contacts,
  banks: s.banks,
  bills: s.bills,
  billsDismissed: s.billsDismissed,
  limits: s.limits,
  goals: s.goals,
})

/** No accounts, no money: what a new account or a fresh guest starts with. */
export const emptyData = (): Data => ({ accounts: [], transactions: [], loans: [], settlements: [], note: { text: '', imported: [], updatedAt: todayISO() }, statement: null, plan: null, incomes: [], fx: null, contacts: [], banks: [], bills: [], billsDismissed: [], limits: [], goals: [] })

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

      prevPage: null,
      setPage: (page) => set((s) => (page === s.page ? {} : { page, prevPage: s.page, lastPage: page === 'new' ? s.lastPage : page })),
      focus: null,
      goTo: (page, focus) => set((s) => ({ page, focus, lastPage: page === 'new' ? s.lastPage : page })),
      clearFocus: () => set({ focus: null }),
      displayCurrency: 'USD',
      rates: { ...DEFAULT_RATES },
      ratesUpdatedAt: null,
      ratesLive: true,
      setRatesLive: (ratesLive) => {
        set({ ratesLive })
        if (ratesLive) void get().refreshRates(true)
      },
      refreshRates: async (force = false) => {
        const s = get()
        if (!s.ratesLive && !force) return 'manual'
        if (!force && !ratesStale(s.ratesUpdatedAt)) return 'fresh'
        try {
          const live = await fetchLiveRates()
          const cur = get()
          const rates = { ...cur.rates, ...live }
          const fx = cur.fx ? { ...cur.fx, rate: rateBetween(rates, cur.currency, cur.fx.currency) } : cur.fx
          set({ rates, fx, ratesUpdatedAt: new Date().toISOString(), ratesLive: true })
          applyFormat(get())
          return 'updated'
        } catch {
          return 'offline'
        }
      },
      setDisplayCurrency: (displayCurrency) => {
        set({ displayCurrency })
        applyFormat(get())
      },
      setRate: (code, perMain) => {
        if (!(perMain > 0)) return
        const s = get()
        const main = s.rates[s.currency] ?? DEFAULT_RATES[s.currency] ?? 1
        set({ rates: { ...s.rates, [code]: perMain * main }, fx: s.fx?.currency === code ? { ...s.fx, rate: perMain } : s.fx, ratesLive: false })
        applyFormat(get())
      },
      setCurrency: (currency) => {
        set((s) => ({ currency, displayCurrency: s.displayCurrency === s.currency ? currency : s.displayCurrency }))
        applyFormat(get())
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

      addAccount: (a, bucketId) => {
        const acc = { openedAt: todayISO(), ...a, id: uid('acc') }
        get().checkpoint()
        set((s) => {
          const accounts = [...s.accounts, acc]
          if (!s.plan) return { accounts }
          // Every account sits in a bucket: the one picked, or the best guess.
          const buckets = bucketId ? s.plan.buckets.map((b) => (b.id === bucketId ? { ...b, accountIds: [...b.accountIds, acc.id] } : b)) : s.plan.buckets
          return { accounts, plan: withAccounts({ ...s.plan, buckets }, accounts) }
        })
        return acc
      },
      updateAccount: (id, patch) => set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),
      archiveAccount: (id) => {
        get().checkpoint()
        set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? { ...a, archived: true } : a)) }))
      },
      restoreAccount: (id) => {
        get().checkpoint()
        set((s) => {
          const accounts = s.accounts.map((a) => (a.id === id ? { ...a, archived: false } : a))
          return { accounts, plan: s.plan ? withAccounts(s.plan, accounts) : s.plan }
        })
      },

      addTransaction: (t) => {
        const tx = { ...t, id: uid('t') }
        get().checkpoint()
        set((s) => ({ transactions: [...s.transactions, tx] }))
        return tx
      },
      addTransactions: (list) => {
        if (!list.length) return 0
        get().checkpoint()
        set((s) => ({ transactions: [...s.transactions, ...list.map((t) => ({ ...t, id: uid('t') }))] }))
        return list.length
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
          note: l.reason,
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

      addBill: (b) => {
        const bill = { ...b, id: uid('b') }
        get().checkpoint()
        set((s) => ({ bills: [...s.bills, bill] }))
        return bill
      },
      updateBill: (id, p) => {
        get().checkpoint()
        set((s) => ({ bills: s.bills.map((b) => (b.id === id ? { ...b, ...p } : b)) }))
      },
      removeBill: (id) => {
        get().checkpoint()
        set((s) => ({ bills: s.bills.filter((b) => b.id !== id) }))
      },
      payBill: (id, opts = {}) => {
        const s = get()
        const b = s.bills.find((x) => x.id === id)
        if (!b) return
        s.checkpoint()
        const date = opts.date ?? todayISO()
        const due = nextDue(b, date)
        const txns = opts.log !== false && b.accountId
          ? [...s.transactions, { id: uid('t'), date, accountId: b.accountId, amount: -b.amount, description: b.name, category: b.category ?? 'Bills', kind: 'expense' as const, source: 'manual' as const, ...(b.original ? { original: b.original } : {}) }]
          : s.transactions
        set({ transactions: txns, bills: s.bills.map((x) => (x.id === id ? { ...x, lastPaid: date, nextDate: dueAfter(x, due) } : x)) })
      },
      dismissBillSuggestion: (key) => set((s) => ({ billsDismissed: [...s.billsDismissed, key] })),
      billReminders: false,
      setBillReminders: (billReminders) => set({ billReminders }),
      notified: {},
      markNotified: (key) => set((s) => ({ notified: { ...s.notified, [key]: todayISO() } })),

      bankInbox: '',
      bankReview: [],
      bankSeen: [],
      setBankDefaultAccount: (bankDefaultAccount) => set({ bankDefaultAccount }),
      addBankAlerts: (text) => {
        const t = text.trim()
        if (!t) return 0
        // Keep the last ~60k characters: plenty for a few months of alerts.
        set((s) => ({ bankInbox: `${s.bankInbox}\n\n${t}`.trim().slice(-60_000) }))
        return get().syncBank()
      },
      syncBank: () => {
        const s = get()
        const seen = new Set(s.bankSeen)
        const fresh = parseAlerts(s.bankInbox, s.currency).filter((a) => !seen.has(a.fp))
        const bankNames = Object.fromEntries(allBanks(s.banks).map((b) => [b.id, b.name]))
        const items = toReviewItems(fresh, { accounts: s.accounts, transactions: s.transactions, main: s.currency, rates: s.rates, defaultAccountId: s.bankDefaultAccount, bankNames })
        set({ bankReview: [...s.bankReview, ...items], bankSeen: [...s.bankSeen, ...fresh.map((a) => a.fp)].slice(-3000), bankSyncedAt: new Date().toISOString() })
        return items.length
      },
      updateBankItem: (id, patch) => set((s) => ({ bankReview: s.bankReview.map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
      acceptBankItems: (ids) => {
        const s = get()
        const pick = s.bankReview.filter((x) => ids.includes(x.id) && x.accountId)
        if (!pick.length) return 0
        s.checkpoint()
        const txns: Transaction[] = pick.map((x) => ({
          id: uid('t'),
          date: x.date,
          accountId: x.accountId,
          amount: x.amount,
          description: x.description,
          category: x.category,
          kind: x.amount > 0 ? 'income' : 'expense',
          source: x.source === 'alert' ? 'alert' : x.source === 'note' ? 'note' : 'bank',
          ...(x.original ? { original: x.original } : {}),
        }))
        const done = new Set(pick.map((x) => x.id))
        set((st) => ({ transactions: [...st.transactions, ...txns], bankReview: st.bankReview.filter((x) => !done.has(x.id)) }))
        return txns.length
      },
      skipBankItems: (ids) => set((s) => ({ bankReview: s.bankReview.filter((x) => !ids.includes(x.id)) })),
      setLimit: (l) => {
        get().checkpoint()
        set((s) => (l.id && s.limits.some((x) => x.id === l.id)
          ? { limits: s.limits.map((x) => (x.id === l.id ? { ...x, ...l, id: x.id } : x)) }
          : { limits: [...s.limits, { ...l, id: uid('lim') }] }))
      },
      removeLimit: (id) => {
        get().checkpoint()
        set((s) => ({ limits: s.limits.filter((x) => x.id !== id) }))
      },
      setGoal: (g) => {
        get().checkpoint()
        set((s) => (g.id && s.goals.some((x) => x.id === g.id)
          ? { goals: s.goals.map((x) => (x.id === g.id ? { ...x, ...g, id: x.id } : x)) }
          : { goals: [...s.goals, { ...g, id: uid('g'), createdAt: todayISO() }] }))
      },
      removeGoal: (id) => {
        get().checkpoint()
        set((s) => ({ goals: s.goals.filter((x) => x.id !== id) }))
      },

      setNoteText: (text) => set((s) => ({ note: { ...s.note, text, updatedAt: todayISO() } })),
      setNoteEdit: (fp, edit) => {
        const s = get()
        s.checkpoint()
        const edits = { ...(s.note.edits ?? {}) }
        if (edit) edits[fp] = edit
        else delete edits[fp]
        const note = { ...s.note, edits }
        // Keep an already-added loan in step with the corrected line.
        const e = parseNote(note.text, s.accounts, noteOptions({ ...s, note })).find((x) => x.fingerprint === fp)
        const loans = e?.kind === 'loan'
          ? s.loans.map((l) => (l.noteFp === fp ? { ...l, date: e.date, lenderId: e.lenderId, borrowerId: e.borrowerId, amount: e.amount, reason: e.reason, contactId: e.contactId, original: e.original, status: l.repaid >= e.amount ? l.status : 'open' as const } : l))
          : s.loans
        set({ note, loans })
      },
      importNote: (only, source = 'note') => {
        const s = get()
        const entries = parseNote(s.note.text, s.accounts, noteOptions(s)).filter(
          (e): e is Exclude<NoteEntry, { kind: 'unclear' }> =>
            e.kind !== 'unclear' && !s.note.imported.includes(e.fingerprint) && (!only || only.includes(e.fingerprint)),
        )
        if (!entries.length) return { loans: 0, repayments: 0, inflows: 0 }
        s.checkpoint()
        let loans = [...s.loans]
        const settlements = [...s.settlements]
        const inflows: BankItem[] = []
        let nLoans = 0
        let nRepay = 0
        for (const e of entries) {
          if (e.kind === 'inflow') {
            // Money in waits on Balance until it's marked received.
            inflows.push({ id: uid('in'), fp: `note:${e.fingerprint}`, noteFp: e.fingerprint, date: e.date, accountId: e.accountId, amount: e.amount, ...(e.original ? { original: e.original } : {}), description: e.reason, category: guessCategory(e.reason, e.amount), source: 'note', raw: e.line })
          } else if (e.kind === 'loan') {
            loans.push({ id: uid('l'), date: e.date, lenderId: e.lenderId, borrowerId: e.borrowerId, amount: e.amount, repaid: e.paid ? e.amount : 0, reason: e.reason, mode: e.mode, status: e.paid ? 'balanced' : 'open', ...(e.paid ? { balancedAt: e.date } : {}), ...(e.original ? { original: e.original } : {}), ...(e.contactId ? { contactId: e.contactId } : {}), noteFp: e.fingerprint, source })
            nLoans++
          } else {
            const r = applySettlement(loans, e.fromId, e.toId, e.amount, e.date)
            loans = r.loans
            settlements.push({ id: uid('s'), date: e.date, fromId: e.fromId, toId: e.toId, amount: e.amount, loanIds: r.loanIds, note: e.reason, noteFp: e.fingerprint })
            nRepay++
          }
        }
        set({ loans, settlements, bankReview: [...s.bankReview, ...inflows], note: { ...s.note, imported: [...s.note.imported, ...entries.map((e) => e.fingerprint)] } })
        return { loans: nLoans, repayments: nRepay, inflows: inflows.length }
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

      setPlan: (plan) => {
        get().checkpoint()
        set({ plan: plan ? withAccounts(plan, get().accounts) : null })
      },
      planSetup: null,
      planPrompted: false,
      uses: [],
      setUses: (uses) => set({ uses }),
      saveNudgeDismissed: false,
      welcomed: false,
      setWelcomed: () => set({ welcomed: true }),
      dismissSaveNudge: () => set({ saveNudgeDismissed: true }),
      views: {},
      setView: (key, v) => set((s) => ({ views: { ...s.views, [key]: v } })),
      setPlanSetup: (planSetup) => set((s) => ({ planSetup, planPrompted: s.planPrompted || !!planSetup })),
      setFx: (fx) => {
        const s = get()
        const main = s.rates[s.currency] ?? DEFAULT_RATES[s.currency] ?? 1
        set({ fx, rates: fx ? { ...s.rates, [fx.currency]: fx.rate * main } : s.rates })
        applyFormat(get())
      },
      addContact: (c) => {
        const contact = { ...c, name: c.name.trim(), id: uid('ct') }
        get().checkpoint()
        set((s) => ({ contacts: [...s.contacts, contact] }))
        return contact
      },
      updateContact: (id, patch) => {
        get().checkpoint()
        set((s) => ({ contacts: s.contacts.map((c) => (c.id === id ? { ...c, ...patch } : c)) }))
      },
      removeContact: (id) => {
        get().checkpoint()
        set((s) => ({
          contacts: s.contacts.filter((c) => c.id !== id),
          transactions: s.transactions.map((t) => (t.contactId === id ? { ...t, contactId: undefined } : t)),
          incomes: s.incomes.map((i) => (i.contactId === id ? { ...i, contactId: undefined } : i)),
        }))
      },
      assignAccount: (accountId, bucketId) => {
        const plan = get().plan
        if (!plan) return
        // Open shares headed for this account follow the bucket, not the account.
        set((s) => moveAccount(plan, s.incomes, accountId, bucketId))
      },
      addBank: (name) => {
        const s = get()
        const hit = s.banks.find((b) => b.name.toLowerCase() === name.trim().toLowerCase())
        if (hit) return hit
        const bank = customBank(uid('bank'), name, s.banks.length)
        set({ banks: [...s.banks, bank] })
        return bank
      },
      logIncome: ({ amount, accountId, date = todayISO(), original, note, contactId, category = 'Salary' }) => {
        const s = get()
        if (!s.plan || !(amount > 0)) return null
        s.checkpoint()
        const from = s.contacts.find((c) => c.id === contactId)?.name
        const txn: Transaction = { id: uid('t'), date, accountId, amount: +amount.toFixed(2), description: from ? `From ${from}` : note?.split('\n')[0] || 'Income', category, kind: 'income', source: 'manual', contactId }
        const income: Income = { id: uid('inc'), date, accountId, amount: txn.amount, original, note, contactId, planId: s.plan.id, shares: splitIncome(s.plan, txn.amount, accountId), txnIds: [txn.id] }
        set((x) => ({ incomes: [...x.incomes, income], transactions: [...x.transactions, txn] }))
        return income
      },
      markShare: (incomeId, bucketId, status, opts = {}) => {
        const s = get()
        const inc = s.incomes.find((i) => i.id === incomeId)
        const share = inc?.shares.find((x) => x.bucketId === bucketId)
        if (!inc || !share) return
        s.checkpoint()
        const date = todayISO()
        let loans = s.loans
        const txns: Transaction[] = []
        let next = { ...share, note: opts.note ?? share.note }
        if (status === 'sent' || status === 'part') {
          const adv = adviseAll(s.incomes, s.loans).get(shareKey(inc.id, share.bucketId))
          const cash = +(opts.amount ?? adv?.send ?? 0).toFixed(2)
          // Netting closes loans between the two accounts without moving money twice:
          // the cash transfer below is the only real movement.
          const netted = adv?.netted ?? 0
          if (status === 'sent' && netted > 0) loans = applySettlement(loans, share.toAccountId, inc.accountId, netted, date).loans
          if (status === 'sent' && netted < 0) loans = applySettlement(loans, inc.accountId, share.toAccountId, -netted, date).loans
          if (cash > 0) {
            const label = s.plan?.buckets.find((b) => b.id === bucketId)?.name ?? 'Plan'
            txns.push(
              { id: uid('t'), date, accountId: inc.accountId, amount: -cash, description: `${label} share sent`, category: 'Transfer', kind: 'transfer', source: 'manual' },
              { id: uid('t'), date, accountId: share.toAccountId, amount: cash, description: `${label} share received`, category: 'Transfer', kind: 'transfer', source: 'manual' },
            )
          }
          const covered = cash + (status === 'sent' ? netted : 0)
          const sent = +Math.min(share.amount, share.sent + covered).toFixed(2)
          next = { ...next, sent, status: status === 'sent' || sent >= share.amount - 0.005 ? 'sent' : 'part', doneAt: date }
        } else if (status === 'kept') {
          next = { ...next, status: 'kept', doneAt: date }
        } else {
          next = { ...next, status: 'todo', sent: 0, doneAt: undefined }
        }
        set((x) => ({
          loans,
          transactions: [...x.transactions, ...txns],
          incomes: x.incomes.map((i) => (i.id === incomeId ? { ...i, txnIds: [...(i.txnIds ?? []), ...txns.map((t) => t.id)], shares: i.shares.map((y) => (y.bucketId === bucketId ? next : y)) } : i)),
        }))
      },
      deleteIncome: (id) => {
        const s = get()
        const inc = s.incomes.find((i) => i.id === id)
        if (!inc) return
        s.checkpoint()
        const drop = new Set(inc.txnIds ?? [])
        set((x) => ({ incomes: x.incomes.filter((i) => i.id !== id), transactions: x.transactions.filter((t) => !drop.has(t.id)) }))
      },

      resetToSample: () => {
        get().checkpoint()
        set({ ...sampleData() })
      },
      clearAll: () => {
        get().checkpoint()
        set({ accounts: [], transactions: [], loans: [], settlements: [], note: { text: '', imported: [], updatedAt: todayISO() }, statement: null, plan: null, incomes: [], contacts: [], banks: [], bills: [], billsDismissed: [], limits: [], goals: [] })
      },
      replaceData: (d) => {
        get().checkpoint()
        set(d)
      },
    }),
    {
      name: 'kashalo:data:v1',
      // Saves from before Contacts existed start with none, not the sample ones.
      merge: (persisted, current) => {
        if (!persisted) return current
        const p = persisted as Partial<State>
        return { ...current, ...p, contacts: p.contacts ?? [], banks: p.banks ?? [], bills: p.bills ?? [], billsDismissed: p.billsDismissed ?? [], bankReview: p.bankReview ?? [], bankSeen: p.bankSeen ?? [], bankInbox: p.bankInbox ?? '', limits: p.limits ?? [], goals: p.goals ?? [], welcomed: p.welcomed ?? true, displayCurrency: p.displayCurrency ?? p.currency ?? current.displayCurrency, rates: { ...DEFAULT_RATES, ...p.rates } }
      },
      partialize: (s) => ({ ...snapshot(s), currency: s.currency, displayCurrency: s.displayCurrency, rates: s.rates, ratesUpdatedAt: s.ratesUpdatedAt, ratesLive: s.ratesLive, theme: s.theme, profile: s.profile, navCollapsed: s.navCollapsed, planPrompted: s.planPrompted, views: s.views, uses: s.uses, saveNudgeDismissed: s.saveNudgeDismissed, welcomed: s.welcomed, billReminders: s.billReminders, notified: s.notified, bankInbox: s.bankInbox, bankReview: s.bankReview, bankSeen: s.bankSeen, bankSyncedAt: s.bankSyncedAt, bankDefaultAccount: s.bankDefaultAccount }),
      onRehydrateStorage: () => (s) => {
        if (s) applyFormat({ currency: s.currency, displayCurrency: s.displayCurrency ?? s.currency, rates: { ...DEFAULT_RATES, ...s.rates } })
        // Older saves could leave accounts outside every bucket: sort them in.
        if (s?.plan) queueMicrotask(() => useStore.setState((x) => (x.plan ? { plan: withAccounts(x.plan, x.accounts) } : {})))
      },
    },
  ),
)

export { fingerprint }
