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
  /** Bank from the bank list (or one the user added). Picks the logo and colour, and matches statements. */
  bankId?: string
  /** The account's own currency, when it isn't the main one. Amounts are still stored in the main currency. */
  currency?: string
  /** When it was added to Kashalo; the opening balance shows in the Ledger on this day. */
  openedAt?: string
  /** Last 4 digits of the account number, as statements show it. */
  last4?: string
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
  /** Who paid or was paid: a person, organisation, customer or bot from Contacts. */
  contactId?: string
  /** When written in another currency: the amount as written and the rate used. */
  original?: ForeignAmount
}

export type ContactKind = 'person' | 'organisation' | 'customer' | 'bot'

/** Someone money comes from or goes to. Kept simple: a name and how to reach them. */
export interface Contact {
  id: string
  name: string
  kind: ContactKind
  phone?: string
  email?: string
  /** A small picture as a data URL. */
  avatar?: string
}

export type EntrySource = 'manual' | 'note' | 'statement' | 'assistant' | 'sample' | 'alert' | 'bank' | 'import'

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
  /** When the entry was written in a second currency: the amount as written and the rate used. */
  original?: ForeignAmount
  /** The shared-note line this loan came from, so the note can link to it. */
  noteFp?: string
  /** Who it was for, from Contacts. */
  contactId?: string
}

/** An amount written in a second currency, e.g. ₦20,000 at 1,400 per dollar. */
export interface ForeignAmount {
  amount: number
  currency: string
  /** Units of `currency` per one unit of the main currency. */
  rate: number
}

/** The second currency the person also uses, and how many of it make one of the main currency. */
export interface FxSetting {
  currency: string
  rate: number
}

/** One slice of a percentage plan, e.g. "Essentials, 20%, rent and food, held in Bills". */
export interface Bucket {
  id: string
  name: string
  percent: number
  /** What this money is for, in the person's own words. */
  purpose: string
  /** Short "used for" tags: rent, food, courses… */
  usedFor: string[]
  /** Accounts that hold this bucket's money. The first is where new shares are sent. */
  accountIds: string[]
  /** Keep at least this many months of the essentials baseline here; warn below it. */
  floorMonths?: number
  /** Optional split inside the bucket, e.g. 50% active / 50% pending. Percents of this bucket. */
  split?: { label: string; percent: number }[]
  /** A balance to aim for in this bucket. */
  target?: number
  /** The person's own notes. Floor, split, target and "used for" are read from them. */
  notes?: string
}

/** A percentage plan: how every income is divided. */
export interface Plan {
  id: string
  name: string
  buckets: Bucket[]
  createdAt: string
}

export type ShareStatus = 'todo' | 'sent' | 'part' | 'kept'

/** One bucket's slice of an income, and whether it has been moved to the bucket's account. */
export interface Share {
  bucketId: string
  amount: number
  /** Where the share should go; the receiving account when the bucket already lives there. */
  toAccountId: string
  status: ShareStatus
  /** How much was actually sent so far. */
  sent: number
  note?: string
  doneAt?: string
}

/** Money that came in, split by the plan into shares. */
export interface Income {
  id: string
  date: string
  accountId: string
  /** In the main currency. */
  amount: number
  original?: ForeignAmount
  note?: string
  /** Who it came from. */
  contactId?: string
  planId: string
  shares: Share[]
  /** Ledger entries this income created (the income itself and any sends), removed with it. */
  txnIds?: string[]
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
  noteFp?: string
}

export interface NoteState {
  text: string
  /** Fingerprints of note lines already turned into to-dos. */
  imported: string[]
  updatedAt: string
  /** Corrections to how Kash read a line, keyed by the line's fingerprint. */
  edits?: Record<string, NoteEdit>
}

/** A person's fix to one note line: anything set here wins over what Kash read. */
export interface NoteEdit {
  kind?: 'loan' | 'repayment' | 'inflow'
  /** For money in: the account it landed in. */
  accountId?: string
  amount?: number
  original?: ForeignAmount
  lenderId?: string
  borrowerId?: string
  contactId?: string
  date?: string
  reason?: string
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

export type Cadence = 'weekly' | 'monthly' | 'quarterly' | 'yearly'

/** A bill or subscription that comes round on a schedule. */
export interface Bill {
  id: string
  name: string
  /** In the main currency. */
  amount: number
  original?: ForeignAmount
  cadence: Cadence
  /** The next time it's due (YYYY-MM-DD). */
  nextDate: string
  /** Where it's paid from; its bucket follows from the plan. */
  accountId?: string
  category?: string
  /** How many days before the due date to remind. */
  remindDays: number
  source: 'detected' | 'manual'
  /** The payee key it was spotted from, so the same one isn't suggested twice. */
  key?: string
  lastPaid?: string
}

/** A monthly spending cap on one category, optionally inside a plan bucket. */
export interface Limit {
  id: string
  category: string
  /** Per month, in the main currency. */
  amount: number
  bucketId?: string
}

/** Something to save up for, by a date. */
export interface Goal {
  id: string
  name: string
  /** In the main currency. */
  target: number
  /** YYYY-MM-DD */
  date: string
  /** Progress follows this account's balance, or else the bucket's accounts. */
  accountId?: string
  bucketId?: string
  createdAt: string
}

export type Page = 'new' | 'overview' | 'plan' | 'accounts' | 'contacts' | 'ledger' | 'balance' | 'bills' | 'note' | 'statements' | 'bank' | 'settings' | 'profile' | 'chats' | 'notifications'

/** A transaction that came in from a bank connection or a pasted alert, waiting for a yes. */
export interface BankItem {
  id: string
  /** Stable fingerprint, so the same alert is never queued twice. */
  fp: string
  date: string
  /** '' when Kash couldn't tell which account. */
  accountId: string
  /** True when Kash matched the account from the alert itself (digits or bank name). */
  accountGuessed?: boolean
  /** Signed, in the main currency. */
  amount: number
  original?: ForeignAmount
  description: string
  category: string
  /** An entry already in the ledger that looks like the same one. */
  duplicateOf?: string
  source: 'alert' | 'mono' | 'plaid' | 'note'
  /** The shared-note line it came from. */
  noteFp?: string
  raw?: string
}
