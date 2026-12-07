export type AccountKind = 'checking' | 'savings' | 'wallet' | 'investment' | 'credit' | 'cash'

export interface Account {
  id: string
  name: string
  /** Where the account lives: bank, app or physical location. */
  institution: string
  kind: AccountKind
  /** What the account is for, in plain words. */
  purpose: string
  /** Spending categories this account is meant to pay for. Used to spot one account covering another's costs. */
  categories: string[]
  openingBalance: number
  /** Optional amount the account should hold (e.g. a bills buffer). */
  target?: number
  /** Last digits or nicknames that appear on statements, for matching transfers. */
  aliases: string[]
  colorSlot: number
  archived?: boolean
}

export type TxnKind = 'expense' | 'income' | 'transfer'

export interface Transaction {
  id: string
  date: string // YYYY-MM-DD
  accountId: string
  /** Signed: negative = money out. */
  amount: number
  description: string
  category: string
  kind: TxnKind
  source?: EntrySource
}

export type EntrySource = 'manual' | 'note' | 'statement' | 'assistant' | 'sample'

/**
 * Money one account took from (or was covered by) another, which needs paying back.
 * mode "transfer": money physically moved lender -> borrower.
 * mode "covered": the lender paid a cost that belongs to the borrower.
 */
export interface Loan {
  id: string
  date: string
  lenderId: string
  borrowerId: string
  amount: number
  repaid: number
  reason: string
  mode: 'transfer' | 'covered'
  status: 'open' | 'balanced'
  balancedAt?: string
  source: EntrySource
}

/** A repayment actually sent from one account to another. */
export interface Settlement {
  id: string
  date: string
  fromId: string
  toId: string
  amount: number
  loanIds: string[]
  note?: string
}

export interface NoteState {
  text: string
  /** Fingerprints of note lines already turned into to-dos. */
  imported: string[]
  updatedAt: string
}

export interface StatementRow {
  id: string
  date: string
  description: string
  amount: number
  category: string
}

export type FlagKind = 'transfer-out' | 'transfer-in' | 'covered' | 'matched' | 'spending' | 'income'

export interface StatementFlag {
  rowId: string
  kind: FlagKind
  counterpartId?: string
  message: string
  /** Proposed loan if the user accepts. */
  proposal?: Omit<Loan, 'id' | 'repaid' | 'status'>
  handled?: 'recorded' | 'imported' | 'ignored'
}

export interface LoadedStatement {
  accountId: string
  fileName: string
  rows: StatementRow[]
  flags: StatementFlag[]
  loadedAt: string
}

export type Page = 'new' | 'overview' | 'accounts' | 'ledger' | 'balance' | 'note' | 'statements' | 'settings'
