import type { Account, AccountKind } from './types'

export type BankKind = 'bank' | 'fintech' | 'crypto' | 'broker' | 'cash'
export type BankGroup = 'Nigeria' | 'Banks' | 'Fintech & payments' | 'Crypto' | 'Investing' | 'Other' | 'Added by you'

export interface Bank {
  id: string
  name: string
  /** Used for the logo. Custom banks may have none. */
  domain?: string
  /** Brand colour, used for the monogram and to pick the account's colour. */
  color: string
  kind: BankKind
  group: BankGroup
  /** Other ways the bank shows up in file names, statement headers and descriptions. */
  aliases: string[]
  custom?: boolean
}

const b = (id: string, name: string, domain: string | undefined, color: string, kind: BankKind, group: BankGroup, aliases: string[] = []): Bank => ({ id, name, domain, color, kind, group, aliases })

/** A starter directory of popular banks, apps, exchanges and brokers. Anything missing can be added. */
export const BANKS: Bank[] = [
  b('access', 'Access Bank', 'accessbankplc.com', '#F37021', 'bank', 'Nigeria', ['access bank', 'accessbank']),
  b('gtbank', 'GTBank', 'gtbank.com', '#E35205', 'bank', 'Nigeria', ['guaranty trust', 'gtb', 'gtco']),
  b('zenith', 'Zenith Bank', 'zenithbank.com', '#E30613', 'bank', 'Nigeria', ['zenith']),
  b('firstbank', 'First Bank', 'firstbanknigeria.com', '#003B65', 'bank', 'Nigeria', ['firstbank', 'first bank of nigeria', 'fbn']),
  b('uba', 'UBA', 'ubagroup.com', '#D71E28', 'bank', 'Nigeria', ['united bank for africa']),
  b('fidelity-ng', 'Fidelity Bank', 'fidelitybank.ng', '#1D3C78', 'bank', 'Nigeria', []),
  b('stanbic', 'Stanbic IBTC', 'stanbicibtcbank.com', '#0033A1', 'bank', 'Nigeria', ['stanbic', 'ibtc']),
  b('sterling', 'Sterling Bank', 'sterling.ng', '#DB353A', 'bank', 'Nigeria', ['sterling']),
  b('wema', 'Wema Bank', 'wemabank.com', '#7A1F6E', 'bank', 'Nigeria', ['wema', 'alat']),
  b('fcmb', 'FCMB', 'fcmb.com', '#5C2D91', 'bank', 'Nigeria', ['first city monument']),
  b('union', 'Union Bank', 'unionbankng.com', '#00AEEF', 'bank', 'Nigeria', []),
  b('ecobank', 'Ecobank', 'ecobank.com', '#005A8B', 'bank', 'Nigeria', []),
  b('polaris', 'Polaris Bank', 'polarisbanklimited.com', '#7B2E8E', 'bank', 'Nigeria', ['polaris']),
  b('providus', 'Providus Bank', 'providusbank.com', '#E3A519', 'bank', 'Nigeria', ['providus']),
  b('kuda', 'Kuda', 'kuda.com', '#40196D', 'fintech', 'Nigeria', []),
  b('opay', 'OPay', 'opayweb.com', '#1DCF9F', 'fintech', 'Nigeria', []),
  b('moniepoint', 'Moniepoint', 'moniepoint.com', '#0357EE', 'fintech', 'Nigeria', []),
  b('palmpay', 'PalmPay', 'palmpay.com', '#5B2CC9', 'fintech', 'Nigeria', []),
  b('carbon', 'Carbon', 'getcarbon.co', '#3A2BCB', 'fintech', 'Nigeria', []),
  b('fairmoney', 'FairMoney', 'fairmoney.ng', '#1B1F6B', 'fintech', 'Nigeria', []),

  b('chase', 'Chase', 'chase.com', '#117ACA', 'bank', 'Banks', ['jpmorgan', 'jp morgan']),
  b('bofa', 'Bank of America', 'bankofamerica.com', '#E31837', 'bank', 'Banks', ['bofa']),
  b('wells', 'Wells Fargo', 'wellsfargo.com', '#D71E28', 'bank', 'Banks', []),
  b('citi', 'Citi', 'citi.com', '#056DAE', 'bank', 'Banks', ['citibank']),
  b('capitalone', 'Capital One', 'capitalone.com', '#004977', 'bank', 'Banks', ['capital one 360']),
  b('ally', 'Ally', 'ally.com', '#650360', 'bank', 'Banks', ['ally bank']),
  b('hsbc', 'HSBC', 'hsbc.com', '#DB0011', 'bank', 'Banks', []),
  b('barclays', 'Barclays', 'barclays.co.uk', '#00AEEF', 'bank', 'Banks', []),

  b('revolut', 'Revolut', 'revolut.com', '#191C1F', 'fintech', 'Fintech & payments', []),
  b('wise', 'Wise', 'wise.com', '#163300', 'fintech', 'Fintech & payments', ['transferwise']),
  b('monzo', 'Monzo', 'monzo.com', '#FF4F40', 'fintech', 'Fintech & payments', []),
  b('paypal', 'PayPal', 'paypal.com', '#003087', 'fintech', 'Fintech & payments', []),
  b('payoneer', 'Payoneer', 'payoneer.com', '#FF4800', 'fintech', 'Fintech & payments', []),
  b('grey', 'Grey', 'grey.co', '#2B2B2B', 'fintech', 'Fintech & payments', ['grey.co', 'grey finance']),
  b('raenest', 'Raenest', 'raenest.com', '#5B3DF5', 'fintech', 'Fintech & payments', ['geegpay']),

  b('binance', 'Binance', 'binance.com', '#F0B90B', 'crypto', 'Crypto', []),
  b('bybit', 'Bybit', 'bybit.com', '#F7A600', 'crypto', 'Crypto', []),
  b('coinbase', 'Coinbase', 'coinbase.com', '#0052FF', 'crypto', 'Crypto', []),

  b('fidelity', 'Fidelity Investments', 'fidelity.com', '#368727', 'broker', 'Investing', ['fidelity']),
  b('robinhood', 'Robinhood', 'robinhood.com', '#00C805', 'broker', 'Investing', []),
  b('bamboo', 'Bamboo', 'investbamboo.com', '#FF5A1F', 'broker', 'Investing', ['investbamboo']),
  b('risevest', 'Risevest', 'risevest.com', '#0898A0', 'broker', 'Investing', ['rise vest']),

  b('cash', 'Cash', undefined, '#22A77A', 'cash', 'Other', ['wallet at home', 'cash wallet']),
]

export const BANK_GROUPS: BankGroup[] = ['Added by you', 'Nigeria', 'Banks', 'Fintech & payments', 'Crypto', 'Investing', 'Other']

const CUSTOM_COLOURS = ['#2F80ED', '#FF7A45', '#22A77A', '#F2B43B', '#8B7CF6', '#E8659A']

/** A bank the user typed in because it wasn't in the list. */
export function customBank(id: string, name: string, existing = 0): Bank {
  return { id, name: name.trim(), color: CUSTOM_COLOURS[existing % CUSTOM_COLOURS.length], kind: 'bank', group: 'Added by you', aliases: [], custom: true }
}

export const allBanks = (custom: Bank[] = []) => [...custom, ...BANKS]

const norm = (s: string) => s.toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ')
const termsOf = (bk: Bank) =>
  [bk.name, ...bk.aliases, bk.domain?.split('.')[0]]
    .filter((t): t is string => !!t && t.length >= 3)
    .map(norm)

const hasWord = (text: string, term: string) => {
  const i = text.indexOf(term)
  if (i < 0) return false
  // Look at every occurrence for a clean word boundary.
  for (let at = i; at >= 0; at = text.indexOf(term, at + 1)) {
    const before = text[at - 1]
    const after = text[at + term.length]
    if ((!before || !/[a-z0-9]/.test(before)) && (!after || !/[a-z0-9]/.test(after))) return true
  }
  return false
}

/** The bank named in some text (a file name, statement header, description). The longest name wins. */
export function matchBank(text: string, banks: Bank[] = BANKS): Bank | undefined {
  const t = norm(text)
  let best: { bank: Bank; len: number } | undefined
  for (const bk of banks) {
    for (const term of termsOf(bk)) {
      if (term.length > (best?.len ?? 0) && hasWord(t, term)) best = { bank: bk, len: term.length }
    }
  }
  return best?.bank
}

/** The bank an account lives at: its saved bank, or one read from where it says it lives. */
export function bankOfAccount(a: Pick<Account, 'bankId' | 'institution'>, custom: Bank[] = []): Bank | undefined {
  const banks = allBanks(custom)
  if (a.bankId) {
    const hit = banks.find((x) => x.id === a.bankId)
    if (hit) return hit
  }
  return a.institution ? matchBank(a.institution.split('·')[0], banks) : undefined
}

export function kindForBank(bk: Bank): AccountKind {
  return bk.kind === 'fintech' ? 'wallet' : bk.kind === 'crypto' || bk.kind === 'broker' ? 'investment' : bk.kind === 'cash' ? 'cash' : 'checking'
}

const SERIES_HUES = [214, 17, 158, 40, 248, 336]

/** The palette colour (1-6) closest to a bank's brand colour, so the account reads as that bank everywhere. */
export function colourSlotFor(hex: string): number {
  const m = hex.replace('#', '').match(/.{2}/g)
  if (!m) return 1
  const [r, g, bl] = m.map((x) => parseInt(x, 16) / 255)
  const max = Math.max(r, g, bl)
  const min = Math.min(r, g, bl)
  const d = max - min
  if (d < 0.12) return 5 // near-black or grey brands
  let h = max === r ? ((g - bl) / d) % 6 : max === g ? (bl - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + 360) % 360
  let best = 0
  SERIES_HUES.forEach((sh, i) => {
    const dist = (x: number) => Math.min(Math.abs(x - h), 360 - Math.abs(x - h))
    if (dist(sh) < dist(SERIES_HUES[best])) best = i
  })
  return best + 1
}

export const monogram = (name: string) =>
  name
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || '?'

/** Words a statement or description may use for an account: name, last 4, nicknames and its bank. */
export function accountWords(a: Account, custom: Bank[] = []): string[] {
  const bk = bankOfAccount(a, custom)
  return [a.name, a.institution.split('·')[0], ...(a.aliases ?? []), a.last4 ?? '', ...(bk ? [bk.name, ...bk.aliases] : [])]
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 3)
}

/**
 * Which account a statement belongs to, from its file name and first lines.
 * Last 4 digits count most, then the account's name, then its bank (only when one account uses that bank).
 * Returns nothing when it can't tell, so the app can ask.
 */
export function detectStatementAccount(fileName: string, text: string, accounts: Account[], custom: Bank[] = []): Account | undefined {
  const head = norm(`${fileName} ${text.split(/\r?\n/).slice(0, 6).join(' ')}`)
  const live = accounts.filter((a) => !a.archived)
  const banks = allBanks(custom)
  const named = matchBank(head, banks)
  const scored = live
    .map((a) => {
      let score = 0
      if (a.last4 && new RegExp(`(^|\\D)${a.last4}(\\D|$)`).test(head)) score += 4
      if (a.name.length >= 3 && hasWord(head, norm(a.name))) score += 2
      if ((a.aliases ?? []).some((al) => al.length >= 3 && hasWord(head, norm(al)))) score += 2
      const bk = bankOfAccount(a, custom)
      if (named && bk?.id === named.id) score += live.filter((x) => bankOfAccount(x, custom)?.id === named.id).length === 1 ? 3 : 1
      return { a, score }
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score)
  if (!scored.length) return undefined
  if (scored[1] && scored[1].score === scored[0].score) return undefined
  return scored[0].a
}
