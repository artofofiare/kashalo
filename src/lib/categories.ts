export const CATEGORIES = [
  'Groceries',
  'Dining',
  'Transport',
  'Rent',
  'Utilities',
  'Subscriptions',
  'Shopping',
  'Health',
  'Travel',
  'Entertainment',
  'Gifts & family',
  'Fees',
  'Investing',
  'Salary',
  'Side income',
  'Transfer',
  'Other',
] as const

const RULES: [RegExp, string][] = [
  [/salary|payroll|wages|direct dep/i, 'Salary'],
  [/freelance|invoice|upwork|fiverr|etsy payout|stripe payout/i, 'Side income'],
  [/whole ?foods|trader joe|grocer|supermarket|aldi|kroger|safeway|tesco|sainsbury|shoprite|farmers market|supermarket/i, 'Groceries'],
  [/restaurant|cafe|coffee|starbucks|chipotle|pizza|doordash|uber ?eats|deliveroo|grubhub|bar /i, 'Dining'],
  [/uber(?! ?eats)|lyft|bolt|metro|subway fare|transit|fuel|gas station|shell|chevron|parking|train/i, 'Transport'],
  [/rent|landlord|property mgmt|lease/i, 'Rent'],
  [/electric|power|water|internet|comcast|verizon|at&t|utility|broadband|phone bill/i, 'Utilities'],
  [/netflix|spotify|apple\.com|icloud|youtube|disney|hbo|prime video|adobe|notion|chatgpt|claude|subscription/i, 'Subscriptions'],
  [/amazon|target|zara|h&m|ikea|best buy|shop/i, 'Shopping'],
  [/pharmacy|cvs|walgreens|clinic|dental|doctor|gym|fitness/i, 'Health'],
  [/airline|airbnb|hotel|booking\.com|expedia|delta|united|flight/i, 'Travel'],
  [/cinema|movie|concert|ticketmaster|steam|playstation|xbox/i, 'Entertainment'],
  [/gift|mum|mom|dad|family|church|donation/i, 'Gifts & family'],
  [/fee|charge|interest|overdraft|commission/i, 'Fees'],
  [/vanguard|fidelity|robinhood|schwab|invest|etf|brokerage/i, 'Investing'],
]

export function guessCategory(description: string, amount?: number): string {
  for (const [re, cat] of RULES) if (re.test(description)) return cat
  if (amount !== undefined && amount > 0) return 'Side income'
  return 'Other'
}
