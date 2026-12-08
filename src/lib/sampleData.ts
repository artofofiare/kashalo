import type { Account, Contact, Loan, NoteState, Settlement, Transaction } from './types'
import { addDays, todayISO } from './format'

/** Small deterministic RNG so sample data is stable between reloads. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

export const SAMPLE_ACCOUNTS: Account[] = [
  {
    id: 'acc_everyday',
    name: 'Everyday',
    institution: 'Chase · Total Checking',
    kind: 'checking',
    purpose: 'Day-to-day spending: groceries, dining, transport. Salary lands here first.',
    categories: ['Groceries', 'Dining', 'Transport', 'Shopping', 'Entertainment', 'Health'],
    openingBalance: 2150,
    aliases: ['chase', '4821', 'everyday'],
    colorSlot: 1,
  },
  {
    id: 'acc_bills',
    name: 'Bills',
    institution: 'Capital One · 360 Checking',
    kind: 'checking',
    purpose: 'Fixed costs only: rent, utilities and subscriptions. Should always hold next month’s bills.',
    categories: ['Rent', 'Utilities', 'Subscriptions'],
    openingBalance: 2600,
    target: 2400,
    aliases: ['capital one', '360', '0937', 'bills'],
    colorSlot: 2,
  },
  {
    id: 'acc_emergency',
    name: 'Emergency Fund',
    institution: 'Ally · High-yield savings',
    kind: 'savings',
    purpose: 'Six months of essentials. Only for real emergencies, and always paid back.',
    categories: [],
    openingBalance: 11800,
    target: 12000,
    aliases: ['ally', '5512', 'emergency'],
    colorSlot: 3,
  },
  {
    id: 'acc_goals',
    name: 'Travel & Goals',
    institution: 'Revolut · Savings vault',
    kind: 'savings',
    purpose: 'Saving up for trips and planned big purchases.',
    categories: ['Travel'],
    openingBalance: 3100,
    aliases: ['revolut', 'vault', 'travel'],
    colorSlot: 4,
  },
  {
    id: 'acc_invest',
    name: 'Investments',
    institution: 'Fidelity · Brokerage',
    kind: 'investment',
    purpose: 'Long-term index funds. Monthly auto-invest from Everyday.',
    categories: ['Investing'],
    openingBalance: 18400,
    aliases: ['fidelity', 'brokerage'],
    colorSlot: 5,
  },
  {
    id: 'acc_cash',
    name: 'Cash',
    institution: 'Wallet at home',
    kind: 'cash',
    purpose: 'Small cash for markets, tips and splitting bills with friends.',
    categories: ['Gifts & family'],
    openingBalance: 180,
    aliases: ['cash', 'atm'],
    colorSlot: 6,
  },
]

const merchants: Record<string, [string, number, number][]> = {
  Groceries: [['Whole Foods Market', 40, 140], ['Trader Joe’s', 25, 90], ['Local farmers market', 15, 45]],
  Dining: [['Blue Bottle Coffee', 5, 9], ['Chipotle', 12, 18], ['Dinner with friends', 35, 90], ['DoorDash', 22, 48]],
  Transport: [['Uber', 11, 32], ['Metro card top-up', 20, 40], ['Shell fuel', 35, 60]],
  Shopping: [['Amazon', 18, 120], ['Target', 20, 80]],
  Entertainment: [['AMC cinema', 15, 32], ['Ticketmaster', 45, 120]],
  Health: [['Equinox gym', 85, 85], ['CVS Pharmacy', 8, 35]],
}

/** Made-up people and businesses for the sample data. */
export const SAMPLE_CONTACTS: Contact[] = [
  { id: 'ct_studio', name: 'Northwind Studio', kind: 'customer', email: 'billing@northwind.example' },
  { id: 'ct_landlord', name: 'Elm Street Lettings', kind: 'organisation', phone: '+1 555 0100' },
  { id: 'ct_friend', name: 'Sam (friend)', kind: 'person', phone: '+1 555 0142' },
  { id: 'ct_bot', name: 'Auto-invest bot', kind: 'bot' },
]

export function buildSampleData(): {
  accounts: Account[]
  transactions: Transaction[]
  loans: Loan[]
  settlements: Settlement[]
  note: NoteState
} {
  const r = rng(42)
  const today = todayISO()
  const start = addDays(today, -130)
  const tx: Transaction[] = []
  let n = 0
  const push = (date: string, accountId: string, amount: number, description: string, category: string) => {
    if (date > today) return
    tx.push({ id: `t_${++n}`, date, accountId, amount: +amount.toFixed(2), description, category, kind: category === 'Transfer' ? 'transfer' : amount >= 0 ? 'income' : 'expense', source: 'sample' })
  }

  for (let i = 0; i <= 130; i++) {
    const date = addDays(start, i)
    const dom = Number(date.slice(8, 10))
    // Monthly fixed flows
    if (dom === 1) {
      push(date, 'acc_everyday', 3400, 'ACME Corp payroll', 'Salary')
      push(date, 'acc_bills', -1850, 'Rent · Parkside Apartments', 'Rent')
    }
    if (dom === 15) push(date, 'acc_everyday', 3400, 'ACME Corp payroll', 'Salary')
    if (dom === 3) push(date, 'acc_bills', 1950, 'Monthly bills allowance from Everyday', 'Transfer')
    if (dom === 3) push(date, 'acc_everyday', -1950, 'Transfer to Bills allowance', 'Transfer')
    if (dom === 10) push(date, 'acc_everyday', -380, 'Toyota Financial · car payment', 'Transport')
    if (dom === 18) push(date, 'acc_everyday', -450, 'Nelnet student loan', 'Fees')
    if (dom === 5) push(date, 'acc_bills', -(92 + r() * 40), 'Con Edison electric', 'Utilities')
    if (dom === 7) push(date, 'acc_bills', -65, 'Verizon Fios internet', 'Utilities')
    if (dom === 9) push(date, 'acc_bills', -15.49, 'Netflix', 'Subscriptions')
    if (dom === 9) push(date, 'acc_bills', -11.99, 'Spotify', 'Subscriptions')
    if (dom === 12) push(date, 'acc_bills', -20, 'Claude Pro subscription', 'Subscriptions')
    if (dom === 2) push(date, 'acc_invest', 1000, 'Auto-invest from Everyday', 'Transfer')
    if (dom === 2) push(date, 'acc_everyday', -1000, 'Auto-invest to Fidelity', 'Transfer')
    if (dom === 16) push(date, 'acc_goals', 400, 'Monthly saving from Everyday', 'Transfer')
    if (dom === 16) push(date, 'acc_everyday', -400, 'Monthly saving to Revolut vault', 'Transfer')
    if (dom === 20) push(date, 'acc_emergency', +(11800 * 0.0035).toFixed(2), 'Interest paid', 'Side income')
    if (dom === 22 && r() > 0.4) push(date, 'acc_everyday', 350 + Math.round(r() * 500), 'Freelance invoice · Studio North', 'Side income')
    // Investment drift
    if (dom === 28) push(date, 'acc_invest', +(18400 * (r() * 0.03 - 0.008)).toFixed(2), 'Market value change', 'Investing')

    // Daily variable spending
    const count = r() < 0.35 ? 0 : r() < 0.7 ? 1 : 2
    for (let k = 0; k < count; k++) {
      const cats = Object.keys(merchants)
      const weights = [0.3, 0.28, 0.18, 0.12, 0.06, 0.06]
      let x = r()
      let ci = 0
      while (ci < weights.length - 1 && x > weights[ci]) x -= weights[ci++]
      const cat = cats[ci]
      const list = merchants[cat]
      const [name, lo, hi] = list[Math.floor(r() * list.length)]
      push(date, 'acc_everyday', -(lo + r() * (hi - lo)), name, cat)
    }
    if (r() < 0.06) push(date, 'acc_cash', -(5 + Math.round(r() * 25)), 'Market & tips', 'Gifts & family')
  }
  // Last month's travel
  push(addDays(today, -48), 'acc_goals', -640, 'Delta Air Lines · ATL–NYC', 'Travel')
  push(addDays(today, -47), 'acc_goals', -410, 'Airbnb · Brooklyn', 'Travel')

  const loans: Loan[] = [
    { id: 'l_1', date: addDays(today, -96), lenderId: 'acc_invest', borrowerId: 'acc_goals', amount: 300, repaid: 300, reason: 'Flight deposit before payday', mode: 'transfer', status: 'balanced', balancedAt: addDays(today, -80), source: 'sample' },
    { id: 'l_2', date: addDays(today, -61), lenderId: 'acc_emergency', borrowerId: 'acc_everyday', amount: 680, repaid: 280, reason: 'Car repair at Midas', mode: 'transfer', status: 'open', source: 'sample' },
    { id: 'l_3', date: addDays(today, -33), lenderId: 'acc_goals', borrowerId: 'acc_bills', amount: 450, repaid: 0, reason: 'Rent short after annual insurance', mode: 'transfer', status: 'open', source: 'sample' },
    { id: 'l_4', date: addDays(today, -19), lenderId: 'acc_everyday', borrowerId: 'acc_bills', amount: 15.49, repaid: 15.49, reason: 'Netflix charged to the wrong card', mode: 'covered', status: 'balanced', balancedAt: addDays(today, -15), source: 'sample' },
    { id: 'l_5', date: addDays(today, -9), lenderId: 'acc_bills', borrowerId: 'acc_everyday', amount: 120, repaid: 0, reason: 'Groceries before payday', mode: 'transfer', status: 'open', source: 'note' },
    { id: 'l_6', date: addDays(today, -4), lenderId: 'acc_emergency', borrowerId: 'acc_everyday', amount: 240, repaid: 0, reason: 'Vet bill for Milo', mode: 'transfer', status: 'open', source: 'note' },
    { id: 'l_7', date: addDays(today, -2), lenderId: 'acc_cash', borrowerId: 'acc_everyday', amount: 40, repaid: 0, reason: 'Paid cash for Uber split', mode: 'covered', status: 'open', source: 'note' },
  ]
  const settlements: Settlement[] = [
    { id: 's_1', date: addDays(today, -80), fromId: 'acc_goals', toId: 'acc_invest', amount: 300, loanIds: ['l_1'] },
    { id: 's_2', date: addDays(today, -30), fromId: 'acc_everyday', toId: 'acc_emergency', amount: 280, loanIds: ['l_2'], note: 'Part payment' },
    { id: 's_3', date: addDays(today, -15), fromId: 'acc_bills', toId: 'acc_everyday', amount: 15.49, loanIds: ['l_4'] },
  ]

  const note: NoteState = {
    text: [
      '# Money moves — shared note',
      '# One line per move. Queue them, then mark them sent on Balance.',
      '',
      `${addDays(today, -9)} Bills -> Everyday 120 for groceries before payday`,
      `${addDays(today, -4)} Took 240 from Emergency Fund to Everyday for the vet (Milo)`,
      `${addDays(today, -2)} Cash covered 40 for Everyday — Uber split`,
      `Everyday borrowed 60 from Travel & Goals for concert tickets`,
      `Bills paid 18.99 for Everyday (Amazon order on wrong card)`,
    ].join('\n'),
    imported: [],
    updatedAt: today,
  }

  return { accounts: SAMPLE_ACCOUNTS, transactions: tx, loans, settlements, note }
}
